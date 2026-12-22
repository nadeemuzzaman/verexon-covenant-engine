import { NextResponse, type NextRequest } from "next/server"
import { createServerClient } from "@supabase/ssr"
import { authConfig, isEmailAllowed, isPublicPath } from "@/lib/auth/config"
import { SESSION_MARKER, expireHostOnly, isAuthCookie, sessionCookieOptions } from "@/lib/auth/shared-session"

// Optimistic gate: refreshes the Supabase session cookie and sends anyone
// without a valid session to /sign-in (pages) or a 401 (API). The dashboard
// layout and every API handler re-check the user server-side as well.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isApi = pathname.startsWith("/api/")
  const cfg = authConfig()

  if (!cfg.configured) {
    if (isPublicPath(pathname)) return NextResponse.next()
    return deny(request, isApi)
  }

  let response = NextResponse.next({ request })
  const cookieOptions = sessionCookieOptions(request.headers.get("host"))
  const supabase = createServerClient(cfg.url, cfg.anonKey, {
    cookieOptions,
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value)
        response = NextResponse.next({ request })
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options)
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
      response.cookies.set(c.name, c.value, { ...cookieOptions, maxAge: 400 * 24 * 60 * 60 })
    }
  }
  response.cookies.set(SESSION_MARKER, "1", { path: "/", sameSite: "lax", secure: true, httpOnly: true, maxAge: 400 * 24 * 60 * 60 })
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
