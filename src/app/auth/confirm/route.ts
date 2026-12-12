import { NextResponse, type NextRequest } from "next/server"
import type { EmailOtpType } from "@supabase/supabase-js"
import { createSupabaseServerClient } from "@/lib/supabase/auth"

// Landing point for Supabase email templates that use token_hash links
// (sign-up confirmation, invite, recovery, email change). These work even when the
// link is opened on another device. Invitees and resets go to choosing a password.
export async function GET(request: NextRequest) {
  const url = request.nextUrl
  const tokenHash = url.searchParams.get("token_hash")
  const type = url.searchParams.get("type") as EmailOtpType | null

  if (tokenHash && type) {
    const supabase = await createSupabaseServerClient()
    if (supabase) {
      const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
      if (!error) {
        const dest = type === "invite" || type === "recovery" ? "/update-password" : "/dashboard"
        return NextResponse.redirect(new URL(dest, url.origin))
      }
    }
  }
  return NextResponse.redirect(new URL("/sign-in?error=link", url.origin))
}
