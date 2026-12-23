import { createClient } from "@supabase/supabase-js"

/**
 * Sign-up ticket (platform_0015, audit PLAT-07). After this product's own checks pass,
 * the server records a one-time ticket for the email; Supabase Auth's "before user
 * created" hook then makes the account only when a fresh ticket is there, so a direct
 * call to Supabase Auth with the public key can't skip the checks. Needs the service
 * key. Returns false when no ticket could be issued; the sign-up still goes ahead and
 * is refused only once the hook is switched on.
 */
export async function issueSignupTicket(email: string, app: string): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !key) {
    console.warn(`[signup] no service key, so no sign-up ticket for ${app}`)
    return false
  }
  try {
    const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    const { error } = await admin.schema("platform").rpc("issue_signup_ticket", { p_email: email, p_app: app })
    if (error) {
      console.error("[signup] ticket failed:", error.message)
      return false
    }
    return true
  } catch (e) {
    console.error("[signup] ticket failed:", e instanceof Error ? e.message : e)
    return false
  }
}

/** True when Supabase Auth refused the account in the sign-up hook (no fresh ticket). */
export function refusedBySignupGuard(error: { status?: number } | null | undefined): boolean {
  return !!error && error.status === 403
}

export const SIGNUP_GUARD_MESSAGE = "We couldn't create the account just now. Please try again in a moment."
