import { afterEach, describe, expect, it, vi } from "vitest"
import { issueSignupTicket, refusedBySignupGuard } from "@/lib/auth/signup-ticket"

describe("sign-up ticket (platform_0015, audit PLAT-07)", () => {
  afterEach(() => vi.unstubAllEnvs())
  it("treats only a 403 from Supabase Auth as the guard's refusal", () => {
    expect(refusedBySignupGuard({ status: 403 })).toBe(true)
    expect(refusedBySignupGuard({ status: 422 })).toBe(false)
    expect(refusedBySignupGuard(null)).toBe(false)
  })
  it("issues no ticket and does not throw when the service key is missing", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "")
    await expect(issueSignupTicket("a@b.test", "x_app")).resolves.toBe(false)
  })
})
