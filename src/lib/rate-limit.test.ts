import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it, vi } from "vitest"
vi.mock("next/headers", () => ({ headers: async () => new Headers() }))
import { LIMITS, rateKey } from "./rate-limit"

describe("rate limit keys and limits", () => {
  it("hashes keys so no address or email is stored, case-insensitively", () => {
    const k = rateKey("sign_in_account", "Ann@Acme.test ")
    expect(k).toMatch(/^[0-9a-f]{64}$/)
    expect(k).toBe(rateKey("sign_in_account", "ann@acme.test"))
    expect(k).not.toContain("ann")
  })
  it("uses a different key per bucket for the same value", () => {
    expect(rateKey("sign_in_ip", "1.2.3.4")).not.toBe(rateKey("sign_up_ip", "1.2.3.4"))
  })
  it("keeps every limit inside what the database accepts", () => {
    for (const { limit, window } of Object.values(LIMITS)) {
      expect(limit).toBeGreaterThanOrEqual(1)
      expect(limit).toBeLessThanOrEqual(1000)
      expect(window).toBeGreaterThanOrEqual(60)
      expect(window).toBeLessThanOrEqual(86400)
    }
  })
})

// COV-07: rate-limit keys can't be computed from public information once the
// server secret is set, and the app's limits match the database's.
const publicHash = (bucket: string, v: string) => createHash("sha256").update(`verexon-cov:${bucket}:${v}`, "utf8").digest("hex")

describe("rate-limit keys (COV-07)", () => {
  it("with the server secret, the key is not the public SHA-256 of the email", () => {
    const k = rateKey("sign_in_account", "Victim@Borrower.test", "s".repeat(40))
    expect(k).toMatch(/^[0-9a-f]{64}$/)
    expect(k).not.toBe(publicHash("sign_in_account", "victim@borrower.test"))
    expect(rateKey("sign_in_account", " victim@borrower.test ", "s".repeat(40))).toBe(k)
    expect(rateKey("sign_in_account", "victim@borrower.test", "t".repeat(40))).not.toBe(k)
  })
  it("without a secret it keeps the earlier key, so nothing breaks before the secret is set", () => {
    expect(rateKey("sign_in_account", "victim@borrower.test", null)).toBe(publicHash("sign_in_account", "victim@borrower.test"))
  })
  it("the app's limits match cov_private.rate_limits in cov_0019", () => {
    const sql = readFileSync(path.join(process.cwd(), "supabase/migrations/cov_0019_covenant_terms_and_rate_limits.sql"), "utf8")
    const rows = [...sql.matchAll(/\('([a-z_]+)', (\d+), (\d+), (true|false)\)/g)].map((m) => [m[1], Number(m[2]), Number(m[3])] as const)
    expect(rows.length).toBe(Object.keys(LIMITS).length)
    for (const [bucket, limit, window] of rows) expect(LIMITS[bucket as keyof typeof LIMITS], bucket).toEqual({ limit, window })
  })

  it("COV-R9-01: in production without the secret, email-keyed buckets are skipped; address buckets stay", async () => {
    const { skipBucket } = await import("@/lib/rate-limit")
    const saved = process.env.COV_RATE_LIMIT_SECRET
    delete process.env.COV_RATE_LIMIT_SECRET
    try {
      expect(skipBucket("sign_in_account", { VERCEL_ENV: "production" } as never)).toBe(true)
      expect(skipBucket("email_account", { VERCEL_ENV: "production" } as never)).toBe(true)
      expect(skipBucket("sign_in_ip", { VERCEL_ENV: "production" } as never)).toBe(false)
      expect(skipBucket("sign_in_account", { VERCEL_ENV: "preview" } as never)).toBe(false)
      process.env.COV_RATE_LIMIT_SECRET = "x".repeat(40)
      expect(skipBucket("sign_in_account", { VERCEL_ENV: "production" } as never)).toBe(false)
    } finally {
      if (saved === undefined) delete process.env.COV_RATE_LIMIT_SECRET
      else process.env.COV_RATE_LIMIT_SECRET = saved
    }
  })
})
