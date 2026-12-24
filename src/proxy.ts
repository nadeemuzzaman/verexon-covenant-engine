import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server"
import { createServerClient } from "@supabase/ssr"
import { authConfig, isEmailAllowed, isPublicPath } from "@/lib/auth/config"
import { SESSION_MARKER, SHARED_SESSION_MAX_AGE, expireHostOnly, isAuthCookie, serverCookieOptions, sessionCookieOptions, sessionCookieAge } from "@/lib/auth/shared-session"
import { contentSecurityPolicy, makeNonce } from "@/lib/csp"
import { capture } from "@/lib/observability/posthog"

// Optimistic gate: refreshes the Supabase session cookie and sends anyone
// without a valid session to /sign-in (pages) or a 401 (API). The dashboard
// layout and every API handler re-check the user server-side as well.
export async function proxy(request: NextRequest, event?: NextFetchEvent) {
  const csp = contentSecurityPolicy(makeNonce())
  const response = withCsp(await gate(request, csp), csp)
  if (event && countsAsPageView(request, response)) {
    // Route pattern only (ids and tokens replaced), no user, no query; share pages never counted.
    event.waitUntil(capture("page_viewed", { path: request.nextUrl.pathname, headers: request.headers }).catch(() => false))
  }
  return response
}

function countsAsPageView(request: NextRequest, response: NextResponse): boolean {
  if (request.method !== "GET" || response.status !== 200) return false
  if (request.headers.get("next-action") || request.headers.get("rsc") || request.headers.get("next-router-prefetch") || request.headers.get("purpose") === "prefetch") return false
  const p = request.nextUrl.pathname
  return !/^\/(api|share|auth|_next)(\/|$)/.test(p) && !/\.[a-z0-9]{2,5}$/i.test(p)
}

// The nonce travels to the app on the request headers (Next.js reads the
// policy there to tag its own scripts; the root layout reads x-nonce), and the
// same policy goes back on every response.
function pass(request: NextRequest, csp: string): NextResponse {
  const headers = new Headers(request.headers)
  headers.set("content-security-policy", csp)
  headers.set("x-nonce", csp.match(/'nonce-([^']+)'/)?.[1] ?? "")
  return NextResponse.next({ request: { headers } })
}

function withCsp(response: NextResponse, csp: string): NextResponse {
  response.headers.set("Content-Security-Policy", csp)
  return response
}

async function gate(request: NextRequest, csp: string): Promise<NextResponse> {
  const { pathname } = request.nextUrl
  const isApi = pathname.startsWith("/api/")
  const cfg = authConfig()

  if (!cfg.configured) {
    if (isPublicPath(pathname)) return pass(request, csp)
    return deny(request, isApi)
  }

  let response = pass(request, csp)
  const cookieOptions = sessionCookieOptions(request.headers.get("host"))
  const supabase = createServerClient(cfg.url, cfg.anonKey, {
    cookieOptions: serverCookieOptions(request.headers.get("host")),
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value)
        response = pass(request, csp)
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, sessionCookieAge(name, value, options))
      },
    },
  })

  const { data } = await supabase.auth.getUser()
  const user = data.user && isEmailAllowed(data.user.email) ? data.user : null

  if (!user && !isPublicPath(pathname)) return deny(request, isApi)

  if (user && (pathname === "/sign-in" || pathname === "/sign-up" || pathname === "/")) {
    const url = request.nextUrl.clone()
    url.pathname = "/dashboard"
    url.search = ""
    return NextResponse.redirect(url)
  }

  return withSharedSession(request, response, cookieOptions)
}

// First visit after shared sign-in is switched on: copy this host's own session
// cookies to the parent domain and remove the host-only copies, so nobody is
// signed out by the change. Runs once per browser per product (host-only marker).
function withSharedSession(
  request: NextRequest,
  response: NextResponse,
  cookieOptions: ReturnType<typeof sessionCookieOptions>,
): NextResponse {
  if (!cookieOptions || request.cookies.get(SESSION_MARKER)) return response
  const auth = request.cookies.getAll().filter((c) => isAuthCookie(c.name))
  const already = new Set(response.cookies.getAll().map((c) => c.name))
  for (const c of auth) {
    if (!already.has(c.name)) {
      response.cookies.set(c.name, c.value, { ...cookieOptions, maxAge: SHARED_SESSION_MAX_AGE })
    }
  }
  response.cookies.set(SESSION_MARKER, "1", { path: "/", sameSite: "lax", secure: true, httpOnly: true, maxAge: SHARED_SESSION_MAX_AGE })
  // Raw headers go last: Next rewrites Set-Cookie from its own map on every cookies.set.
  for (const c of auth) response.headers.append("Set-Cookie", expireHostOnly(c.name))
  return response
}

function deny(request: NextRequest, isApi: boolean) {
  if (isApi) return NextResponse.json({ error: "Authentication required." }, { status: 401 })
  const url = request.nextUrl.clone()
  const next = request.nextUrl.pathname + request.nextUrl.search
  url.pathname = "/sign-in"
  url.search = next && next !== "/" ? `?next=${encodeURIComponent(next)}` : ""
  return NextResponse.redirect(url)
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
}
