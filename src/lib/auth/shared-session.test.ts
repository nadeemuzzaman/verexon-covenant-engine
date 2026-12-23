import { afterEach, describe, expect, it } from "vitest"
import { browserCookieOptions, sessionCookieAge, expireHostOnly, isAuthCookie, serverCookieOptions, sessionCookieOptions, sharedCookieDomain } from "@/lib/auth/shared-session"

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
    expect(sessionCookieOptions("covenant.verexonconsultancy.com")).toEqual({ domain: ".verexonconsultancy.com", path: "/", sameSite: "lax", secure: true, httpOnly: true, maxAge: 14 * 24 * 60 * 60 })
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

describe("HttpOnly session cookie (audit CFO-05)", () => {
  it("is HttpOnly for server clients, shared or host-only, and can be switched off", () => {
    process.env.NEXT_PUBLIC_SHARED_SESSION = "on"
    process.env.NEXT_PUBLIC_AUTH_COOKIE_DOMAIN = ".verexonconsultancy.com"
    expect(serverCookieOptions("cfo.verexonconsultancy.com")?.httpOnly).toBe(true)
    expect(serverCookieOptions("localhost:3000")).toMatchObject({ httpOnly: true, path: "/", sameSite: "lax" })
    expect(sessionCookieOptions("localhost:3000")).toBeUndefined()
    process.env.AUTH_COOKIE_HTTP_ONLY = "off"
    expect(serverCookieOptions("localhost:3000")).toBeUndefined()
    expect(serverCookieOptions("cfo.verexonconsultancy.com")?.httpOnly).toBe(false)
    delete process.env.AUTH_COOKIE_HTTP_ONLY
  })
  it("gives browser clients the shared options without the HttpOnly flag", () => {
    process.env.NEXT_PUBLIC_SHARED_SESSION = "on"
    process.env.NEXT_PUBLIC_AUTH_COOKIE_DOMAIN = ".verexonconsultancy.com"
    const o = browserCookieOptions("warroom.verexonconsultancy.com")
    expect(o?.domain).toBe(".verexonconsultancy.com")
    expect(o && "httpOnly" in o).toBe(false)
    expect(browserCookieOptions("localhost:3000")).toBeUndefined()
  })
})

describe("session cookie age (audit PLAT-10)", () => {
  it("keeps 14 days on every session write, leaves removals and other cookies alone", () => {
    expect(sessionCookieAge("sb-abc-auth-token", "x", { maxAge: 400 * 86400, path: "/" })).toEqual({ maxAge: 14 * 86400, path: "/" })
    expect(sessionCookieAge("sb-abc-auth-token.1", "x", undefined)).toEqual({ maxAge: 14 * 86400 })
    expect(sessionCookieAge("sb-abc-auth-token", "", { maxAge: 0 })).toEqual({ maxAge: 0 })
    expect(sessionCookieAge("sb-abc-auth-token", "x", { maxAge: 0 })).toEqual({ maxAge: 0 })
    expect(sessionCookieAge("theme", "dark", { maxAge: 999 })).toEqual({ maxAge: 999 })
  })
})
