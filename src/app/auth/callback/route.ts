import { NextResponse, type NextRequest } from "next/server"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { safeRedirectPath } from "@/lib/auth/safe-next"
import { safePath } from "@/platform-kit/suite-home"

// Landing point for Supabase email links (sign-up confirmation, password reset) that use
// the PKCE "code" flow. Exchanges the one-time code for a session cookie.
export async function GET(request: NextRequest) {
  const url = request.nextUrl
  const code = url.searchParams.get("code")
  // Only same-site paths (PLAT-04, review REV-10): the kit's safePath first, then this
  // app's stricter check (encoded and control-character forms); either refusing gives /dashboard.
  const nextParam = url.searchParams.get("next")
  const kitSafe = nextParam === null ? "/dashboard" : safePath(nextParam)
  const next = kitSafe === null ? "/dashboard" : safeRedirectPath(kitSafe)
  const isRecovery = next === "/update-password"

  if (code) {
    const supabase = await createSupabaseServerClient()
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code)
      if (!error) {
        const target = new URL(next, url.origin)
        return NextResponse.redirect(target.origin === url.origin ? target : new URL("/", url.origin))
      }
    }
    // Supabase has already confirmed the email before sending the person here.
    // If the link was opened in a different browser from the one used to sign
    // up, there's no session to resume, so ask them to sign in instead.
    if (!isRecovery) return NextResponse.redirect(new URL("/sign-in?confirmed=1", url.origin))
  }
  return NextResponse.redirect(new URL("/sign-in?error=link", url.origin))
}
