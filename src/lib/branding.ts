// Umbrella brand name and support contact (platform settings), readable before
// sign-in through cov_public_branding(). Falls back to defaults if the database
// can't be reached, so a settings outage never takes the sign-in page down.

import { cache } from "react"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { APP_NAME, DEFAULT_PLATFORM } from "@/lib/workspace"

export type Branding = { productName: string; supportEmail: string }

export const getBranding = cache(async (): Promise<Branding> => {
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { productName: DEFAULT_PLATFORM.productName, supportEmail: DEFAULT_PLATFORM.supportEmail }
  const { data } = await supabase.rpc("cov_public_branding")
  const d = (data ?? {}) as { product_name?: string; support_email?: string }
  return {
    productName: d.product_name?.trim() || DEFAULT_PLATFORM.productName,
    supportEmail: d.support_email?.trim() || DEFAULT_PLATFORM.supportEmail,
  }
})

export function brandTitle(b: Branding): string {
  return `${b.productName} ${APP_NAME}`
}
