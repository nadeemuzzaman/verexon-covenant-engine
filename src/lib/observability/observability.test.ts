import { afterEach, describe, expect, it, vi } from "vitest"
vi.mock("server-only", () => ({}))
import { routePattern, safeProps, scrubText } from "./scrub"
import { buildEvent, captureError, parseDsn } from "./sentry"
import { buildCapture, capture, optedOut } from "./posthog"
import { upstashAllows } from "./upstash"
import { sendProductEmail } from "./resend"
import { pseudonym } from "./ids"

const SEEDS = ["jane.doe@borrowerco.com", "$1,250,000.50", "45000000", "Acme Holdings LLC", "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9abcdef", "3f2a9c1e-1234-4abc-9def-001122334455", "Jane Doe"]
const leaks = (blob: string) => SEEDS.filter((s) => blob.includes(s))

afterEach(() => vi.unstubAllGlobals())

describe("scrubber", () => {
  it("removes emails, amounts, tokens, ids and quoted names from error text", () => {
    const out = scrubText(`Failed for 'Acme Holdings LLC' (jane.doe@borrowerco.com) amount $1,250,000.50 outstanding 45000000 token eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9abcdef id 3f2a9c1e-1234-4abc-9def-001122334455 by "Jane Doe"`)
    expect(leaks(out)).toEqual([])
  })
  it("turns paths into route patterns without ids, tokens or query", () => {
    expect(routePattern("/certificates/3f2a9c1e-1234-4abc-9def-001122334455?x=jane.doe@borrowerco.com")).toBe("/certificates/[id]")
    expect(routePattern("/share/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcd")).toBe("/share/[token]")
    expect(routePattern("/periods/2026")).toBe("/periods/[n]")
  })
  it("keeps only counts, types and yes/no in properties", () => {
    expect(safeProps({ periods: 4, ok: true, source: "upload", name: "Acme Holdings LLC", amount: 1250000.5, email: "jane.doe@borrowerco.com" })).toEqual({ periods: 4, ok: true, source: "upload" })
  })
})

describe("Sentry", () => {
  it("is off without a DSN and refuses a malformed one", async () => {
    expect(await captureError(new Error("x"), { runtime: "server" }, {} as NodeJS.ProcessEnv)).toBe(false)
    expect(parseDsn("http://k@o1.ingest.de.sentry.io/1")).toBeNull()
    expect(parseDsn("https://abc@o1.ingest.de.sentry.io/123")).toEqual({ url: "https://o1.ingest.de.sentry.io/api/123/store/", key: "abc" })
  })
  it("sends nothing from rule 2 and tags product and route pattern", () => {
    const e = new Error(`Covenant failed for 'Acme Holdings LLC' jane.doe@borrowerco.com $1,250,000.50 3f2a9c1e-1234-4abc-9def-001122334455`)
    const ev = buildEvent(e, { runtime: "server", path: "/facilities/3f2a9c1e-1234-4abc-9def-001122334455?q=Jane Doe" })
    expect(leaks(JSON.stringify(ev))).toEqual([])
    expect(ev.tags.product).toBe("covenant-engine")
    expect(ev.tags.route).toBe("/facilities/[id]")
  })
  it("skips expected redirects and never throws when Sentry is down", async () => {
    const f = vi.fn().mockRejectedValue(new Error("down"))
    vi.stubGlobal("fetch", f)
    const env = { NEXT_PUBLIC_SENTRY_DSN: "https://abc@o1.ingest.de.sentry.io/123" } as unknown as NodeJS.ProcessEnv
    expect(await captureError(Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/x" }), { runtime: "server" }, env)).toBe(false)
    expect(f).not.toHaveBeenCalled()
    expect(await captureError(new Error("boom"), { runtime: "server" }, env)).toBe(false)
  })
})

describe("PostHog", () => {
  it("is off without a key and honours Do Not Track and Global Privacy Control", async () => {
    const f = vi.fn()
    vi.stubGlobal("fetch", f)
    expect(await capture("page_viewed", {}, {} as NodeJS.ProcessEnv)).toBe(false)
    const env = { NEXT_PUBLIC_POSTHOG_KEY: "phc_test", NEXT_PUBLIC_POSTHOG_HOST: "https://eu.i.posthog.com" } as unknown as NodeJS.ProcessEnv
    expect(await capture("page_viewed", { headers: new Headers({ dnt: "1" }) }, env)).toBe(false)
    expect(await capture("page_viewed", { headers: new Headers({ "sec-gpc": "1" }) }, env)).toBe(false)
    expect(f).not.toHaveBeenCalled()
    expect(optedOut(new Headers())).toBe(false)
  })
  it("sends a route pattern, an anonymous id without a secret, and no rule-2 data", () => {
    const body = buildCapture("page_viewed", { distinctId: pseudonym("user", "u-1", {} as NodeJS.ProcessEnv), path: "/certificates/3f2a9c1e-1234-4abc-9def-001122334455", props: { name: "Acme Holdings LLC", periods: 3 } }, "phc_test")
    expect(body.distinct_id).toBe("anon-covenant-engine")
    expect(body.properties.$process_person_profile).toBe(false)
    expect(body.properties.route).toBe("/certificates/[id]")
    expect(leaks(JSON.stringify(body))).toEqual([])
  })
  it("uses an HMAC, never the raw id, when the secret is set", () => {
    const id = pseudonym("user", "3f2a9c1e-1234-4abc-9def-001122334455", { OBSERVABILITY_HMAC_SECRET: "s" } as unknown as NodeJS.ProcessEnv)
    expect(id).toMatch(/^[0-9a-f]{32}$/)
    expect(id).not.toContain("3f2a9c1e")
  })
})

describe("Upstash gate", () => {
  const env = { UPSTASH_REDIS_REST_URL: "https://eu1-test.upstash.io", UPSTASH_REDIS_REST_TOKEN: "t" } as unknown as NodeJS.ProcessEnv
  it("lets everything through when off or down, so the database limit decides", async () => {
    expect(await upstashAllows("sign_in_ip", "k", 1, 60, {} as NodeJS.ProcessEnv)).toBe(true)
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")))
    expect(await upstashAllows("sign_in_ip", "k", 1, 60, env)).toBe(true)
  })
  it("refuses once its own count is over the limit, with a hashed key and an expiry", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => [{ result: 3 }, { result: 1 }] })
    vi.stubGlobal("fetch", f)
    expect(await upstashAllows("sign_in_ip", "jane.doe@borrowerco.com", 2, 60, env)).toBe(false)
    const sent = String(f.mock.calls[0][1].body)
    expect(sent).toContain("EXPIRE")
    expect(sent).toMatch(/cov:dev:sign_in_ip:[0-9a-f]{40}/)
    expect(leaks(sent)).toEqual([])
  })
})

describe("Resend", () => {
  it("is off without a key and only sends to the test mailbox this round", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal("fetch", f)
    expect(await sendProductEmail({ to: "nadeem.zaman.cfo@gmail.com", subject: "s", text: "t" }, {} as NodeJS.ProcessEnv)).toEqual({ sent: false, reason: "off" })
    const env = { RESEND_API_KEY: "re_test" } as unknown as NodeJS.ProcessEnv
    expect(await sendProductEmail({ to: "client@example.com", subject: "s", text: "t" }, env)).toEqual({ sent: false, reason: "recipient_not_allowed" })
    expect(f).not.toHaveBeenCalled()
    expect(await sendProductEmail({ to: "Nadeem.Zaman.CFO@gmail.com", subject: "s", text: "t" }, env)).toEqual({ sent: true })
    expect(JSON.parse(String(f.mock.calls[0][1].body)).from).toBe("Verexon Consultancy <no-reply@verexonconsultancy.com>")
  })
})
