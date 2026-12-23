// Server-side authentication helpers (Supabase Auth, cookie sessions).
//
// Authentication is enforced in three layers:
//   1. src/proxy.ts           — optimistic redirect for every request
//   2. requireUser()          — called by the dashboard layout and server actions
//   3. requireApiUser()       — called by every API route handler
// Any one layer alone would be enough to keep data private; together they make
// it hard for a future change to open a page or endpoint by accident.

import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { createServerClient } from "@supabase/ssr"
import type { User } from "@supabase/supabase-js"
import { authConfig, isEmailAllowed } from "@/lib/auth/config"
import { serverCookieOptions, sessionCookieAge } from "@/lib/auth/shared-session"

export async function createSupabaseServerClient() {
  const cfg = authConfig()
  if (!cfg.configured) return null
  const cookieStore = await cookies()
  const cookieOptions = serverCookieOptions((await headers()).get("host"))
  return createServerClient(cfg.url, cfg.anonKey, {
    cookieOptions,
    // Every Covenant Engine table and RPC lives in the suite schema `cov`
    // (migration cov_0004). Auth calls are unaffected by this setting.
    db: { schema: "cov" },
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, sessionCookieAge(name, value, options))
          }
        } catch {
          // Called from a Server Component, where cookies are read-only. The
          // proxy refreshes the session cookie on the next request instead.
        }
      },
    },
  })
}

/** The signed-in user, or null. Never throws. */
export async function getCurrentUser(): Promise<User | null> {
  // Reading cookies first marks every caller as request-time rendered, so no
  // page that depends on the session (or on live workspace data) is ever
  // prerendered at build time, whether or not auth is configured.
  await cookies()
  const supabase = await createSupabaseServerClient()
  if (!supabase) return null
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) return null
  if (!isEmailAllowed(data.user.email)) return null
  return data.user
}

/** For pages and server actions: the signed-in user, or a redirect to sign-in. */
export async function requireUser(): Promise<User> {
  const user = await getCurrentUser()
  if (!user) redirect("/sign-in")
  return user
}

/** For API route handlers: the signed-in user, or null (caller returns 401). */
export async function requireApiUser(): Promise<User | null> {
  return getCurrentUser()
}

/** The database session type: Supabase client bound to the `cov` schema. */
export type CovDb = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>
