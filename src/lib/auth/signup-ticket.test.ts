import { createHmac } from "node:crypto"
import { afterEach, describe, expect, it, vi } from "vitest"
import { refusedBySignupGuard, signupProof } from "@/lib/auth/signup-ticket"

const SECRET = "0b".repeat(32)

describe("sign-up signature (platform_0015, audit PLAT-07)", () => {
  afterEach(() => vi.unstubAllEnvs())
  it("treats only a 403 from Supabase Auth as the guard's refusal", () => {
    expect(refusedBySignupGuard({ status: 403 })).toBe(true)
    expect(refusedBySignupGuard({ status: 422 })).toBe(false)
    expect(refusedBySignupGuard(null)).toBe(false)
  })
  it("adds nothing when the secret is missing or malformed", () => {
    vi.stubEnv("SIGNUP_GUARD_SECRET", "")
    expect(signupProof("a@b.test", "x_app")).toEqual({})
    vi.stubEnv("SIGNUP_GUARD_SECRET", "not-hex")
    expect(signupProof("a@b.test", "x_app")).toEqual({})
  })
  it("signs lower-case email, product and a 15-minute expiry the way the database checks it", () => {
    vi.stubEnv("SIGNUP_GUARD_SECRET", SECRET)
    const now = 1_766_534_400_000
    const p = signupProof(" New@X.test ", "cfo_suite", now)
    expect(p.signup_exp).toBe(String(now / 1000 + 900))
    const want = createHmac("sha256", Buffer.from(SECRET, "hex")).update(`new@x.test|cfo_suite|${now / 1000 + 900}`).digest("hex")
    expect(p.signup_proof).toBe(want)
  })
})
