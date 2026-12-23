import { NextResponse, type NextRequest } from "next/server"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { safePath } from "@/platform-kit/suite-home"

// Landing point for Supabase email links (sign-up confirmation, password reset) that use
// the PKCE "code" flow. Exchanges the one-time code for a session cookie.
export async function GET(request: NextRequest) {
  const url = request.nextUrl
  const code = url.searchParams.get("code")
  const nextParam = url.searchParams.get("next") ?? "/dashboard"
  // Review REV-10: the kit's safePath refuses "//x", "/\\x" and other paths a browser reads as another site.
  const next = safePath(nextParam) ?? "/dashboard"
  const isRecovery = next === "/update-password"

  if (code) {
    const supabase = await createSupabaseServerClient()
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code)
      if (!error) return NextResponse.redirect(new URL(next, url.origin))
    }
    // Supabase has already confirmed the email before sending the person here.
    // If the link was opened in a different browser from the one used to sign
    // up, there's no session to resume, so ask them to sign in instead.
    if (!isRecovery) return NextResponse.redirect(new URL("/sign-in?confirmed=1", url.origin))
  }
  return NextResponse.redirect(new URL("/sign-in?error=link", url.origin))
}
