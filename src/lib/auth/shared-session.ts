// One sign-in across the Verexon products (platform merge stage 1, design D1 in
// /mnt/project-files/verexon-platform/platform-merge-stage1.md).
//
// All products use the same Supabase project, so their session cookie has the
// same name. Setting that cookie on the parent domain (for example
// ".verexonconsultancy.com") makes a sign-in on one product a sign-in on all,
// and a sign-out on one a sign-out on all. Each product keeps its own address,
// name and sign-up page.
//
// Switched by environment, so it can be turned off without a code change:
//   NEXT_PUBLIC_SHARED_SESSION=on                         turn it on
//   NEXT_PUBLIC_AUTH_COOKIE_DOMAIN=.verexonconsultancy.com the parent domain
// (Public names because browser clients in other products need them; neither is a
// secret. They are read at build time, so a change needs a redeploy.)
// On any other host (*.vercel.app, localhost) cookies stay host-only, so the
// old addresses keep working on their own. Edge-safe: no Node APIs.

export const SESSION_MARKER = "vx_shared_session"

/**
 * How long a shared sign-in cookie lives without use (audit PLAT-01, 23 Dec 2026).
 * The cookie is renewed whenever the session refreshes (about hourly while in use),
 * so active users stay signed in; an abandoned browser loses the session after 14
 * days instead of the Supabase default of 400.
 */
export const SHARED_SESSION_MAX_AGE = 14 * 24 * 60 * 60

function normalisedDomain(): string | null {
  if (process.env.NEXT_PUBLIC_SHARED_SESSION?.trim().toLowerCase() !== "on") return null
  const raw = process.env.NEXT_PUBLIC_AUTH_COOKIE_DOMAIN?.trim().toLowerCase()
  if (!raw) return null
  const bare = raw.replace(/^\./, "")
  // A registrable-looking domain only: letters, digits, hyphens and at least one dot.
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(bare)) return null
  return bare
}

/** The cookie domain to use for this request's host, or undefined for host-only cookies. */
export function sharedCookieDomain(host: string | null | undefined): string | undefined {
  const bare = normalisedDomain()
  if (!bare || !host) return undefined
  const h = host.trim().toLowerCase().replace(/:\d+$/, "")
  if (h === bare || h.endsWith(`.${bare}`)) return `.${bare}`
  return undefined
}

/**
 * The session cookie is HttpOnly (audit CFO-05, 23 Dec 2026): page scripts can't read
 * it, so injected script can't lift the session. Every Verexon product signs in and
 * calls Supabase from server code only, so nothing in the browser needs it.
 * Kill switch, server-side: AUTH_COOKIE_HTTP_ONLY=off (needs a redeploy).
 */
function httpOnlyOn(): boolean {
  return process.env.AUTH_COOKIE_HTTP_ONLY?.trim().toLowerCase() !== "off"
}

/**
 * Cookie options when shared sign-in applies to this host, else undefined (host-only).
 * The proxy reads undefined as "shared sign-in off" for its one-time cookie move.
 */
export function sessionCookieOptions(host: string | null | undefined) {
  const domain = sharedCookieDomain(host)
  return domain ? { domain, path: "/", sameSite: "lax" as const, secure: true, httpOnly: httpOnlyOn(), maxAge: SHARED_SESSION_MAX_AGE } : undefined
}

/** Options for server-side Supabase clients: shared ones, or HttpOnly host-only ones. */
export function serverCookieOptions(host: string | null | undefined) {
  const shared = sessionCookieOptions(host)
  if (shared) return shared
  if (!httpOnlyOn()) return undefined
  return { path: "/", sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", httpOnly: true, maxAge: SHARED_SESSION_MAX_AGE }
}

/** Options for a browser client, which never writes the session: no HttpOnly flag (browsers refuse it from scripts). */
export function browserCookieOptions(host: string | null | undefined) {
  const shared = sessionCookieOptions(host)
  if (!shared) return undefined
  const { httpOnly: _ignored, ...rest } = shared
  void _ignored
  return rest
}

/** Supabase auth cookie names (the session and its chunks, and the PKCE verifier). */
export function isAuthCookie(name: string): boolean {
  return /^sb-[a-z0-9]+-auth-token(-code-verifier)?(\.\d+)?$/.test(name)
}

/** Set-Cookie header value that removes a host-only cookie of this name. */
export function expireHostOnly(name: string): string {
  return `${name}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure; SameSite=Lax`
}

/**
 * Keeps the 14-day limit on every write (audit PLAT-10): @supabase/ssr sets its own
 * 400-day maxAge when it refreshes the session, overriding cookieOptions. Removals
 * (maxAge 0 or an empty value) pass through unchanged.
 */
export function sessionCookieAge<O extends { maxAge?: number } | undefined>(name: string, value: string, options: O): O {
  if (!isAuthCookie(name) || !value || options?.maxAge === 0) return options
  return { ...(options ?? {}), maxAge: SHARED_SESSION_MAX_AGE } as O
}
