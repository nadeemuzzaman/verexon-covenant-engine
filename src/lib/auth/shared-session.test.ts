import { afterEach, describe, expect, it } from "vitest"
import { expireHostOnly, isAuthCookie, sessionCookieOptions, sharedCookieDomain } from "@/lib/auth/shared-session"

afterEach(() => {
  delete process.env.NEXT_PUBLIC_SHARED_SESSION
  delete process.env.NEXT_PUBLIC_AUTH_COOKIE_DOMAIN
})

describe("shared session cookie domain", () => {
  it("is off unless switched on", () => {
    process.env.NEXT_PUBLIC_AUTH_COOKIE_DOMAIN = ".verexonconsultancy.com"
    expect(sharedCookieDomain("cfo.verexonconsultancy.com")).toBeUndefined()
  })
  it("uses the parent domain on product hosts", () => {
    process.env.NEXT_PUBLIC_SHARED_SESSION = "on"
    process.env.NEXT_PUBLIC_AUTH_COOKIE_DOMAIN = ".verexonconsultancy.com"
    expect(sharedCookieDomain("cfo.verexonconsultancy.com")).toBe(".verexonconsultancy.com")
    expect(sharedCookieDomain("WarRoom.VerexonConsultancy.com:443")).toBe(".verexonconsultancy.com")
    expect(sessionCookieOptions("covenant.verexonconsultancy.com")).toEqual({ domain: ".verexonconsultancy.com", path: "/", sameSite: "lax", secure: true, maxAge: 14 * 24 * 60 * 60 })
  })
  it("keeps cookies host-only on other hosts", () => {
    process.env.NEXT_PUBLIC_SHARED_SESSION = "on"
    process.env.NEXT_PUBLIC_AUTH_COOKIE_DOMAIN = "verexonconsultancy.com"
    expect(sharedCookieDomain("verexon-cfo-suite.vercel.app")).toBeUndefined()
    expect(sharedCookieDomain("localhost:3000")).toBeUndefined()
    expect(sharedCookieDomain("evilverexonconsultancy.com")).toBeUndefined()
    expect(sharedCookieDomain(null)).toBeUndefined()
  })
  it("ignores a malformed domain setting", () => {
    process.env.NEXT_PUBLIC_SHARED_SESSION = "on"
    process.env.NEXT_PUBLIC_AUTH_COOKIE_DOMAIN = "com"
    expect(sharedCookieDomain("cfo.verexonconsultancy.com")).toBeUndefined()
  })
  it("recognises only Supabase auth cookies", () => {
    expect(isAuthCookie("sb-ifluepzmvkwokslubczt-auth-token")).toBe(true)
    expect(isAuthCookie("sb-ifluepzmvkwokslubczt-auth-token.1")).toBe(true)
    expect(isAuthCookie("sb-ifluepzmvkwokslubczt-auth-token-code-verifier")).toBe(true)
    expect(isAuthCookie("cfo-prefs")).toBe(false)
    expect(expireHostOnly("x")).toContain("Max-Age=0")
    expect(expireHostOnly("x")).not.toContain("Domain")
  })
})
