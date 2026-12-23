import { describe, expect, it } from "vitest"
import { FALLBACK_ORIGINS, knownOriginOf, ownOriginOf, PRODUCT_ADDRESSES, PRODUCT_ORIGINS, productOriginOf } from "./hosts"
import { CONFIRM_PAGE_HEADERS, confirmPageHtml, postOrigin, readEmailLink, sameOriginPost } from "./email-link"
import { buildSuiteHome, isSuiteKey, safePath, safeOrigin, updatedLabel } from "./suite-home"
import { buildStatus, publishStatus, shortUsd } from "./status"
import { FIRST_STEPS, suiteOnboarding } from "./onboarding"
import { entitlementMode, planAnswer } from "./plan"
import { approvalRefusal, asFirmRole, canApproveChange, firmCan, firmRoleLabel, invitableRoles } from "./team"
import { portfolioWatch, STALE_DAYS } from "./portfolio"
import { inputProblem, leakedStrings, roundDeep, runCompute, shapeResult } from "./compute"

const row = (o: Record<string, unknown>) => ({
  workspace_id: "w1", workspace_name: "Alpha Co", workspace_kind: "company", app_key: "cfo_suite", app_name: "CFO Suite",
  base_url: "https://cfo.verexonconsultancy.com", fallback_url: "https://verexon-cfo-suite.vercel.app",
  headline: "Runway 14 months", figures: [{ label: "Cash", value: "$1.2m", tone: "ok" }], tone: "ok",
  attention: [], computed_at: "2026-12-23T10:00:00Z", ...o,
})

describe("suite home", () => {
  it("needs two products including the current one", () => {
    expect(buildSuiteHome([row({})], "founder", "cfo_suite", "cfo.verexonconsultancy.com")).toBeNull()
    expect(buildSuiteHome([row({}), row({ app_key: "covenant_engine", app_name: "Covenant Engine", base_url: "https://covenant.verexonconsultancy.com" })], "founder", "war_room", "x")).toBeNull()
    const h = buildSuiteHome([row({}), row({ app_key: "covenant_engine", app_name: "Covenant Engine", base_url: "https://covenant.verexonconsultancy.com", headline: null })], "founder", "cfo_suite", "cfo.verexonconsultancy.com")
    expect(h?.cards).toHaveLength(2)
    expect(h?.cards[1]).toMatchObject({ headline: null, figures: [], tone: null, href: "https://covenant.verexonconsultancy.com/" })
  })
  it("uses the Vercel address on a Vercel host and drops foreign hosts", () => {
    const h = buildSuiteHome([row({}), row({ app_key: "covenant_engine", base_url: "https://covenant.verexonconsultancy.com", fallback_url: null }), row({ app_key: "evil", base_url: "https://evil.example" })], "founder", "cfo_suite", "verexon-cfo-suite.vercel.app")
    expect(h?.cards.map((c) => c.href)).toEqual(["https://verexon-cfo-suite.vercel.app/", "https://covenant.verexonconsultancy.com/"])
  })
  it("orders attention act first and refuses unsafe paths", () => {
    const h = buildSuiteHome([
      row({ attention: [{ label: "Watch this", tone: "watch", path: "/a" }, { label: "Bad", tone: "act", path: "//evil.example" }] }),
      row({ app_key: "covenant_engine", base_url: "https://covenant.verexonconsultancy.com", attention: [{ label: "Breach", tone: "act", path: "/f/1" }, { label: "Fine", tone: "ok", path: "/" }] }),
    ], "founder", "cfo_suite", "cfo.verexonconsultancy.com")
    expect(h?.attention.map((a) => a.label)).toEqual(["Breach", "Watch this"])
    expect(h?.attention[0]?.href).toBe("https://covenant.verexonconsultancy.com/f/1")
  })
  it("path and origin rules match the database", () => {
    expect(safePath("/x?y=1")).toBe("/x?y=1")
    for (const bad of ["https://a", "//a", "/a/../b", "a", "/a\\b", "/a b"]) expect(safePath(bad)).toBeNull()
    expect(safeOrigin("http://cfo.verexonconsultancy.com")).toBeNull()
    expect(safeOrigin("https://verexonconsultancy.com.evil.io")).toBeNull()
  })
  it("marks only the active workspace of this product as current", () => {
    const h = buildSuiteHome([row({}), row({ workspace_id: "w2", workspace_name: "Beta Co" }), row({ app_key: "covenant_engine", base_url: "https://covenant.verexonconsultancy.com" })], "founder", "cfo_suite", "cfo.verexonconsultancy.com", ["w2"])
    expect(h?.cards.map((c) => c.current)).toEqual([false, true, false])
    const all = buildSuiteHome([row({}), row({ workspace_id: "w2" }), row({ app_key: "covenant_engine", base_url: "https://covenant.verexonconsultancy.com" })], "founder", "cfo_suite", "x")
    expect(all?.cards.map((c) => c.current)).toEqual([true, true, false])
  })
  it("knows the Assurance suite", () => {
    expect(isSuiteKey("assurance")).toBe(true)
    expect(isSuiteKey("other")).toBe(false)
  })
  it("words the age of a summary", () => {
    const now = new Date("2026-12-23T12:00:00Z")
    expect(updatedLabel("2026-12-23T11:59:40Z", now)).toBe("Updated just now")
    expect(updatedLabel("2026-12-23T11:15:00Z", now)).toBe("Updated 45 min ago")
    expect(updatedLabel("2026-12-21T12:00:00Z", now)).toBe("Updated 2 days ago")
    expect(updatedLabel(null, now)).toBe("")
  })
})

describe("status", () => {
  it("clips, filters and lifts the tone to the worst attention item", () => {
    const p = buildStatus({
      headline: "  Runway   14 months ",
      figures: [{ label: "Cash", value: "$1.2m" }, { label: "", value: "x" }, { label: "a", value: "1" }, { label: "b", value: "1" }, { label: "c", value: "1" }],
      attention: [{ label: "Leverage headroom 6%", tone: "watch", path: "/f" }, { label: "Bad link", tone: "act", path: "https://x" }],
    })
    expect(p).toMatchObject({ p_headline: "Runway 14 months", p_tone: "watch" })
    expect(p?.p_figures).toHaveLength(4)
    expect(p?.p_attention).toEqual([{ label: "Leverage headroom 6%", tone: "watch", path: "/f" }])
    expect(buildStatus({ headline: "  " })).toBeNull()
    expect(buildStatus({ headline: "x".repeat(200) })?.p_headline).toHaveLength(120)
  })
  it("never throws when publishing fails", async () => {
    const err = console.error
    console.error = () => {}
    expect(await publishStatus(async () => ({ error: { message: "missing function" } }), { headline: "x" }, "t")).toBe(false)
    expect(await publishStatus(async () => { throw new Error("down") }, { headline: "x" }, "t")).toBe(false)
    expect(await publishStatus(async () => ({ error: null }), { headline: "x" }, "t")).toBe(true)
    console.error = err
  })
  it("short money", () => {
    expect(shortUsd(1234567)).toBe("$1.2m")
    expect(shortUsd(950000)).toBe("$950k")
    expect(shortUsd(-48200000)).toBe("-$48.2m")
  })
})


describe("suite onboarding", () => {
  const home = (headlines: (string | null)[]) =>
    buildSuiteHome(
      [
        row({ headline: headlines[0] }),
        row({ app_key: "covenant_engine", app_name: "Covenant Engine", base_url: "https://covenant.verexonconsultancy.com", headline: headlines[1] }),
      ],
      "founder", "cfo_suite", "cfo.verexonconsultancy.com",
    )
  it("lists each product's first step and marks published ones done", () => {
    const o = suiteOnboarding(home(["Runway 14 months", null])!)
    expect(o).toMatchObject({ done: 1, total: 2 })
    expect(o?.steps[1]).toMatchObject({ appKey: "covenant_engine", done: false, href: "https://covenant.verexonconsultancy.com/facilities/new" })
  })
  it("disappears once every product has a summary", () => {
    expect(suiteOnboarding(home(["a", "b"])!)).toBeNull()
  })
  it("every first step is a safe in-product path", () => {
    for (const s of Object.values(FIRST_STEPS)) expect(safePath(s.path)).toBe(s.path)
  })
})

describe("plan answer", () => {
  it("obeys a real answer in both modes", () => {
    expect(planAnswer(true, "closed")).toEqual({ kind: "entitled" })
    expect(planAnswer(false, "open")).toEqual({ kind: "not_entitled" })
  })
  it("lets the user in on a failed lookup only in open mode", () => {
    expect(planAnswer(null, "open")).toEqual({ kind: "unknown", letIn: true })
    expect(planAnswer(null, "closed")).toEqual({ kind: "unknown", letIn: false })
  })
  it("reads the mode, defaulting to open", () => {
    expect(entitlementMode(undefined)).toBe("open")
    expect(entitlementMode(" CLOSED ")).toBe("closed")
    expect(entitlementMode("anything")).toBe("open")
  })
})

describe("firm team roles", () => {
  it("grants each role only its actions", () => {
    expect(firmCan("viewer", "read")).toBe(true)
    expect(firmCan("viewer", "edit")).toBe(false)
    expect(firmCan("editor", "edit")).toBe(true)
    expect(firmCan("editor", "approve")).toBe(false)
    expect(firmCan("approver", "approve")).toBe(true)
    expect(firmCan("approver", "manage_team")).toBe(false)
    expect(firmCan("admin", "manage_team")).toBe(true)
    expect(firmCan("owner", "manage_settings")).toBe(true)
  })
  it("treats unknown or missing roles as no access", () => {
    expect(firmCan(null, "read")).toBe(false)
    expect(firmCan("member", "read")).toBe(false)
    expect(firmCan("OWNER", "read")).toBe(false)
    expect(asFirmRole(42)).toBeNull()
    expect(firmRoleLabel(undefined)).toBe("No access")
  })
  it("keeps maker and checker apart", () => {
    expect(canApproveChange("approver", "u2", "u1")).toBe(true)
    expect(canApproveChange("approver", "u1", "u1")).toBe(false)
    expect(canApproveChange("editor", "u2", "u1")).toBe(false)
    expect(canApproveChange("owner", "", "u1")).toBe(false)
    expect(canApproveChange("owner", "u2", undefined)).toBe(false)
    expect(canApproveChange("owner", "u2", "")).toBe(false)
    expect(canApproveChange("approver", null, "u1")).toBe(false)
  })

  it("says why an approval is refused (audit PLAT-12)", () => {
    expect(approvalRefusal("approver", "u2", "u1")).toBeNull()
    expect(approvalRefusal("approver", "u1", "u1")).toMatch(/someone else/)
    expect(approvalRefusal("editor", "u2", "u1")).toMatch(/role can't approve/)
    expect(approvalRefusal("owner", "u2", null)).toMatch(/no preparer/)
    expect(approvalRefusal("owner", "", "u1")).toMatch(/Sign in/)
  })
  it("lets only the owner hand out admin", () => {
    expect(invitableRoles("owner")).toContain("admin")
    expect(invitableRoles("admin")).not.toContain("admin")
    expect(invitableRoles("editor")).toEqual([])
  })
})

describe("portfolio watch", () => {
  const now = new Date("2027-01-31T00:00:00Z")
  const fresh = "2027-01-20T00:00:00Z"
  it("counts each company once, by its worst linked status", () => {
    const w = portfolioWatch([
      { company_id: "a", app_key: "cfo_suite", tone: "ok", computed_at: fresh },
      { company_id: "a", app_key: "covenant_engine", tone: "act", computed_at: fresh },
      { company_id: "b", app_key: "cfo_suite", tone: "watch", computed_at: fresh },
      { company_id: "c", app_key: "covenant_engine", tone: "ok", computed_at: fresh },
    ], now)
    expect(w).toMatchObject({ act: 1, watch: 1, stale: 0, linked: 3 })
    expect(w.attention[1]?.label).toBe("1 portfolio company is on watch for runway or covenants")
    expect(w.attention[0]).toEqual({ label: "1 portfolio company needs action on runway or covenants", tone: "act", path: "/portfolio" })
  })
  it("flags figures not updated recently and ignores unknown tones", () => {
    const w = portfolioWatch([
      { company_id: "a", app_key: "cfo_suite", tone: "strange", computed_at: "2026-11-01T00:00:00Z" },
      { company_id: "b", app_key: "cfo_suite", tone: "ok", computed_at: "not a date" },
    ], now)
    expect(w.act + w.watch).toBe(0)
    expect(w.stale).toBe(2)
    expect(w.attention).toEqual([{ label: `2 portfolio companies: shared figures not updated in ${STALE_DAYS} days`, tone: "watch", path: "/portfolio" }])
  })
  it("says nothing when no company is linked", () => {
    expect(portfolioWatch([], now)).toEqual({ act: 0, watch: 0, stale: 0, linked: 0, attention: [] })
  })
})

describe("server compute (anti-cloning)", () => {
  it("checks input size and rows before any work", () => {
    expect(inputProblem({ grid: [[1], [2]] }, { maxBytes: 1000, maxRows: 1 })).toBe("Up to 1 rows at a time.")
    expect(inputProblem("x".repeat(50), { maxBytes: 10 })).toMatch(/too large/)
    expect(inputProblem([1, 2], { maxBytes: 100, maxRows: 5 })).toBeNull()
  })
  it("keeps only named fields and rounds numbers", () => {
    expect(shapeResult({ total: 1, workings: [1, 2] }, ["total"])).toEqual({ total: 1 })
    expect(roundDeep({ a: 1.23456, b: [2.005, "x"], c: { d: Number.NaN } })).toEqual({ a: 1.23, b: [2.01, "x"], c: { d: Number.NaN } })
  })
  it("runs the engine only when allowed and never throws", async () => {
    const run = async (x: number) => ({ y: x * 2, secret: 7 })
    expect(await runCompute({ input: 2, allow: async () => true, run, shape: (r) => ({ y: r.y }) })).toEqual({ ok: true, value: { y: 4 } })
    expect(await runCompute({ input: 2, allow: async () => false, run, shape: (r) => r })).toMatchObject({ ok: false })
    expect(await runCompute({ input: 2, allow: async () => { throw new Error("db") }, run, shape: (r) => r })).toMatchObject({ ok: false })
    expect(await runCompute({ input: 2, allow: async () => true, run: () => { throw new Error("bad") }, shape: (r) => r })).toEqual({ ok: false, error: "That could not be worked out. Check the input and try again." })
  })
  it("finds engine strings that reached browser code", () => {
    const mod = 'const a = "Debt and fees exceed the sale price, so shareholders receive nothing."; const b = "short"'
    expect(leakedStrings(mod, "x Debt and fees exceed the sale price, so shareholders receive nothing. y")).toHaveLength(1)
    expect(leakedStrings(mod, "nothing here")).toEqual([])
  })
})


describe("product addresses (kit 1.8.0)", () => {
  it("accepts only the four product addresses for redirects", () => {
    expect(productOriginOf("https://pe.verexonconsultancy.com/portfolio")).toBe("https://pe.verexonconsultancy.com")
    expect(productOriginOf("https://evil.verexonconsultancy.com")).toBeNull()
    expect(productOriginOf("https://verexon-war-room.vercel.app")).toBeNull()
    expect(productOriginOf("http://cfo.verexonconsultancy.com")).toBeNull()
    expect(productOriginOf("https://user:pw@cfo.verexonconsultancy.com")).toBeNull()
    expect(productOriginOf(42)).toBeNull()
  })
  it("accepts the products' own Vercel addresses for links, and no other Vercel address", () => {
    expect(knownOriginOf("https://verexon-war-room.vercel.app/x")).toBe("https://verexon-war-room.vercel.app")
    expect(knownOriginOf("https://someone-else.vercel.app")).toBeNull()
    expect(PRODUCT_ORIGINS).toHaveLength(4)
    expect(FALLBACK_ORIGINS.every((o) => o.endsWith(".vercel.app"))).toBe(true)
  })
})

describe("emailed links (kit 1.9.0, audit SEC-01)", () => {
  it("reads only a well-formed token and a known type", () => {
    expect(readEmailLink(new URLSearchParams("token_hash=abcDEF123_-xyz&type=signup"))).toEqual({ tokenHash: "abcDEF123_-xyz", type: "signup" })
    expect(readEmailLink(new URLSearchParams("token_hash=abc&type=signup"))).toBeNull()
    expect(readEmailLink(new URLSearchParams("token_hash=abcdefgh<script>&type=signup"))).toBeNull()
    expect(readEmailLink(new URLSearchParams("token_hash=abcdefghij&type=admin"))).toBeNull()
  })
  it("accepts a POST only from the product's own origin", () => {
    const o = "https://cfo.verexonconsultancy.com"
    expect(sameOriginPost(new Headers({ origin: o }), o)).toBe(true)
    expect(sameOriginPost(new Headers({ origin: "https://warroom.verexonconsultancy.com" }), o)).toBe(false)
    expect(sameOriginPost(new Headers({ origin: "null" }), o)).toBe(false)
    expect(sameOriginPost(new Headers(), o)).toBe(false)
  })
  it("builds a page with no script whose form posts the escaped values back", () => {
    const html = confirmPageHtml({ productName: "CFO <Suite>", tokenHash: "abcdefghij", type: "recovery", action: "/auth/confirm" })
    expect(html).not.toMatch(/<script/i)
    expect(html).toContain('method="post" action="/auth/confirm"')
    expect(html).toContain('name="token_hash" value="abcdefghij"')
    expect(html).toContain("CFO &lt;Suite&gt;")
    expect(html).toContain("Reset your password")
  })
  it("serves the page with a referrer policy that keeps the POST's Origin", () => {
    expect(CONFIRM_PAGE_HEADERS["referrer-policy"]).toBe("same-origin")
    expect(Object.values(CONFIRM_PAGE_HEADERS)).not.toContain("no-referrer")
  })
})

describe("own product addresses (kit 1.10.0)", () => {
  it("each product's main address is in PRODUCT_ORIGINS and its other address is a vercel.app one", () => {
    for (const [, list] of Object.entries(PRODUCT_ADDRESSES)) {
      expect((PRODUCT_ORIGINS as readonly string[]).includes(list[0])).toBe(true)
      expect(list[1].endsWith(".vercel.app")).toBe(true)
    }
    for (const f of FALLBACK_ORIGINS) expect(Object.values(PRODUCT_ADDRESSES).some((l) => (l as readonly string[]).includes(f))).toBe(true)
  })
  it("ownOriginOf accepts only that product's own addresses, and local ones outside production", () => {
    expect(ownOriginOf("https://warroom.verexonconsultancy.com/x", "war_room", { production: true })).toBe("https://warroom.verexonconsultancy.com")
    expect(ownOriginOf("https://verexon-war-room.vercel.app", "war_room", { production: true })).toBe("https://verexon-war-room.vercel.app")
    for (const bad of ["https://cfo.verexonconsultancy.com", "http://warroom.verexonconsultancy.com", "https://warroom.verexonconsultancy.com.evil.io",
      "https://a:b@warroom.verexonconsultancy.com", "https://evil-war-room.vercel.app", "null", "", "http://localhost:3000"])
      expect(ownOriginOf(bad, "war_room", { production: true })).toBeNull()
    expect(ownOriginOf("http://localhost:3303", "war_room", { production: false })).toBe("http://localhost:3303")
    expect(ownOriginOf("http://127.0.0.1:3304", "pe_command_center", { production: false })).toBe("http://127.0.0.1:3304")
    expect(ownOriginOf("http://evil.test", "war_room", { production: false })).toBeNull()
  })
  it("postOrigin reads the Origin header and refuses null, missing and other products", () => {
    const h = (o?: string) => new Headers(o === undefined ? {} : { origin: o })
    expect(postOrigin(h("https://pe.verexonconsultancy.com"), "pe_command_center", true)).toBe("https://pe.verexonconsultancy.com")
    expect(postOrigin(h("https://cfo.verexonconsultancy.com"), "pe_command_center", true)).toBeNull()
    expect(postOrigin(h("null"), "pe_command_center", true)).toBeNull()
    expect(postOrigin(h(), "pe_command_center", true)).toBeNull()
  })
})

