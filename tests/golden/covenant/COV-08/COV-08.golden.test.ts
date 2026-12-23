// COV-08 golden: open redirect after sign-in. A backslash or tab after the leading "/" passes the
// "starts with / but not //" check, and browsers / new URL() treat "/\evil.example" as "//evil.example".
// Covers src/app/(auth)/actions.ts safeNext (signInAction) and src/app/auth/callback/route.ts:10.
// FAILS on main 99cd76d; PASSES once targets are resolved against the app origin and compared.
import { beforeEach, describe, expect, it, vi } from "vitest"
import input from "./input.json"
import expected from "./expected.json"

const ORIGIN = input.appOrigin
const redirected: string[] = []

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: new URL(ORIGIN).host, "x-forwarded-proto": "https" }),
  cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }),
}))
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    redirected.push(url)
    throw Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;replace;${url};307;` })
  },
}))
vi.mock("@/lib/supabase/auth", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      signInWithPassword: async () => ({ data: { user: { email: "user@borrower.test" } }, error: null }),
      exchangeCodeForSession: async () => ({ error: null }),
      signOut: async () => ({ error: null }),
    },
    rpc: async () => ({ data: true, error: null }),
  }),
}))
vi.mock("@/lib/rate-limit", () => ({ rateHit: async () => true, rateBlocked: async () => false, clientIp: async () => "203.0.113.7", minutes: () => 15 }))
vi.mock("@/lib/auth/config", () => ({ isEmailAllowed: () => true }))

const sameOrigin = (target: string) => new URL(target, ORIGIN).origin === ORIGIN

async function signInWith(next: string): Promise<string> {
  const { signInAction } = await import("@/app/(auth)/actions")
  const fd = new FormData()
  fd.set("email", "user@borrower.test")
  fd.set("password", "correct horse battery staple")
  fd.set("next", next)
  redirected.length = 0
  try { await signInAction(undefined, fd) } catch { /* redirect throws */ }
  return redirected[0] ?? ""
}

describe("COV-08 open redirect", () => {
  beforeEach(() => { redirected.length = 0 })
  for (const next of input.maliciousNext) {
    it(`sign-in action keeps ${JSON.stringify(next)} on the app origin`, async () => {
      const target = await signInWith(next)
      expect(target, "sign-in redirected nowhere").not.toBe("")
      expect(sameOrigin(target), `redirect to ${new URL(target, ORIGIN).href}`).toBe(true)
    })
  }
  for (const [next, want] of Object.entries(expected.safeTargets)) {
    it(`sign-in action still honours safe path ${next}`, async () => {
      const target = await signInWith(next)
      if (next === "/update-password") return // not a sign-in destination; only checked on the callback
      expect(new URL(target, ORIGIN).pathname + new URL(target, ORIGIN).search).toBe(want)
    })
  }
  for (const q of input.maliciousCallbackQuery) {
    it(`auth callback keeps ?${q} on the app origin`, async () => {
      const { NextRequest } = await import("next/server")
      const { GET } = await import("@/app/auth/callback/route")
      const res = await GET(new NextRequest(`${ORIGIN}/auth/callback?code=abc&${q}`))
      const loc = res.headers.get("location") ?? ""
      expect(loc).not.toBe("")
      expect(new URL(loc).origin, `callback redirected to ${loc}`).toBe(ORIGIN)
    })
  }
  it("auth callback still honours /update-password", async () => {
    const { NextRequest } = await import("next/server")
    const { GET } = await import("@/app/auth/callback/route")
    const res = await GET(new NextRequest(`${ORIGIN}/auth/callback?code=abc&next=/update-password`))
    expect(res.headers.get("location")).toBe(`${ORIGIN}/update-password`)
  })
})
