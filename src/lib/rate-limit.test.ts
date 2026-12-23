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
