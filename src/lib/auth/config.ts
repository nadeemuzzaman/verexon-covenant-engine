// Auth configuration shared by the proxy (edge-safe, no Node APIs) and server code.

export type AuthConfig =
  | { configured: true; url: string; anonKey: string }
  | { configured: false; url?: undefined; anonKey?: undefined }

export function authConfig(): AuthConfig {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  if (!url || !anonKey) return { configured: false }
  return { configured: true, url, anonKey }
}

/**
 * Optional allow-list. When ALLOWED_EMAILS is set (comma-separated emails or
 * "@domain.com" entries), only those identities may use the portal, even if
 * someone creates a Supabase account. Unset means anyone who signs up and
 * confirms their email may use the portal, in their own private workspace.
 */
export function isEmailAllowed(email: string | null | undefined): boolean {
  const raw = process.env.ALLOWED_EMAILS?.trim()
  if (!raw) return true
  if (!email) return false
  const target = email.toLowerCase()
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .some((entry) => (entry.startsWith("@") ? target.endsWith(entry) : target === entry))
}

/** Routes reachable without a session. Everything else requires sign-in. */
// "/share" serves read-only certificate links (P25). The page checks the token
// itself through cov_shared_certificate(); no other data is reachable there.
export const PUBLIC_PATHS = ["/sign-in", "/sign-up", "/forgot-password", "/auth/callback", "/auth/confirm", "/api/health", "/share"]

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))
}
