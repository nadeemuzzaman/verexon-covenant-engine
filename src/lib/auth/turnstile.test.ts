import { afterEach, describe, expect, it, vi } from "vitest"
import { turnstileOn, verifyTurnstile } from "@/lib/auth/turnstile"

describe("Turnstile check (audit PLAT-06)", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })
  it("is off, and lets the sign-up through, until both keys are set", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret")
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "")
    expect(turnstileOn()).toBe(false)
    await expect(verifyTurnstile(undefined)).resolves.toBe(true)
  })
  describe("when on", () => {
    const on = () => {
      vi.stubEnv("TURNSTILE_SECRET_KEY", "secret")
      vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site")
    }
    it("refuses a missing token without calling Cloudflare", async () => {
      on()
      const f = vi.fn()
      vi.stubGlobal("fetch", f)
      await expect(verifyTurnstile("")).resolves.toBe(false)
      expect(f).not.toHaveBeenCalled()
    })
    it("accepts a confirmed pass for the sign-up action only", async () => {
      on()
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true, action: "signup" }))))
      await expect(verifyTurnstile("tok", "1.2.3.4")).resolves.toBe(true)
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true, action: "login" }))))
      await expect(verifyTurnstile("tok")).resolves.toBe(false)
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: false }))))
      await expect(verifyTurnstile("tok")).resolves.toBe(false)
    })
    it("refuses when Cloudflare can't be reached", async () => {
      on()
      vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down") }))
      await expect(verifyTurnstile("tok")).resolves.toBe(false)
    })
  })
})
