import { NextResponse, type NextRequest } from "next/server"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { CONFIRM_PAGE_HEADERS, confirmPageHtml, postOrigin, readEmailLink } from "@/platform-kit/email-link"

// Landing point for Supabase email templates that use token_hash links
// (sign-up confirmation, invite, recovery, email change). These work even when the
// link is opened on another device. Audit SEC-01: opening the link only shows a
// Continue page; the token is used on the POST from this product's own page.
export async function GET(request: NextRequest) {
  const url = request.nextUrl
  const link = readEmailLink(url.searchParams)
  if (!link) return NextResponse.redirect(new URL("/sign-in?error=link", url.origin))
  return new NextResponse(confirmPageHtml({ productName: "Covenant Engine", ...link, action: "/auth/confirm" }), { headers: { ...CONFIRM_PAGE_HEADERS } })
}

export async function POST(request: NextRequest) {
  const url = request.nextUrl
  // Kit 1.10.0: the POST must come from one of this product's own addresses; the redirect goes back there.
  const from = postOrigin(request.headers, "covenant_engine")
  if (!from) {
    return NextResponse.redirect(new URL("/sign-in?error=link", url.origin), 303)
  }
  const form = await request.formData().catch(() => null)
  const link = form ? readEmailLink(new URLSearchParams([...form.entries()].filter((e): e is [string, string] => typeof e[1] === "string"))) : null
  if (link) {
    const supabase = await createSupabaseServerClient()
    if (supabase) {
      const { error } = await supabase.auth.verifyOtp({ type: link.type, token_hash: link.tokenHash })
      if (!error) {
        const dest = link.type === "invite" || link.type === "recovery" ? "/update-password" : "/dashboard"
        return NextResponse.redirect(new URL(dest, from), 303)
      }
    }
  }
  return NextResponse.redirect(new URL("/sign-in?error=link", url.origin), 303)
}
