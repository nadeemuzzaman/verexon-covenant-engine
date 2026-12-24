// Security events for the platform admin (cov_0015): limits reached on
// sign-in, sign-up, emailed links, imports and share links.

import { createSupabaseServerClient } from "@/lib/supabase/auth"

export type SecurityEvent = { at: string; kind: string; keyPrefix: string; hits: number }

export const SECURITY_EVENT_LABEL: Record<string, string> = {
  sign_in_account: "Account locked after repeated wrong passwords",
  sign_in_ip: "Address refused: too many sign-in attempts",
  sign_up_ip: "Address refused: too many sign-ups",
  email_ip: "Address refused: too many emailed links or resets",
  email_account: "Account refused: too many emailed links or resets",
  import_user: "User reached the hourly import limit",
  share_create_user: "User reached the hourly share-link limit",
  share_view_ip: "Address refused: too many share page opens",
  pe_code_user: "User refused: too many investor code checks",
  rate_table_full: "Rate-limit store full: new addresses allowed without counting (possible flood)",
}

export async function loadSecurityEvents(days = 7): Promise<{ events: SecurityEvent[]; error: string | null }> {
  const db = await createSupabaseServerClient()
  if (!db) return { events: [], error: null }
  const { data, error } = await db.rpc("cov_security_events", { p_days: days })
  if (error) return { events: [], error: error.message }
  return {
    events: ((data ?? []) as Record<string, unknown>[]).map((r) => ({ at: String(r.at), kind: String(r.kind), keyPrefix: String(r.key_prefix), hits: Number(r.hits) })),
    error: null,
  }
}

export const lastDay = (events: SecurityEvent[], now = Date.now()) => events.filter((e) => now - Date.parse(e.at) <= 86_400_000)
