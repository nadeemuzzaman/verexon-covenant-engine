import { describe, expect, it } from "vitest"
import { contentSecurityPolicy, makeNonce } from "./csp"

describe("content security policy", () => {
  it("makes a new 128-bit nonce each time", () => {
    const a = makeNonce(), b = makeNonce()
    expect(a).not.toBe(b)
    expect(atob(a)).toHaveLength(16)
  })
  it("allows scripts only with the nonce in production, no unsafe-inline or eval", () => {
    const csp = contentSecurityPolicy("abc", false)
    const script = csp.split("; ").find((d) => d.startsWith("script-src"))!
    expect(script).toBe("script-src 'self' 'nonce-abc' 'strict-dynamic'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("object-src 'none'")
  })
  it("adds eval only for local development", () => {
    expect(contentSecurityPolicy("abc", true)).toContain("'unsafe-eval'")
  })
})
