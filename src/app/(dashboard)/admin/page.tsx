import type { Metadata } from "next"
import { rateSecretMissingInProduction } from "@/lib/rate-limit"
import { notFound } from "next/navigation"
import { AdminClient, type AdminUserRow } from "@/components/admin/admin-client"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { getActiveContext } from "@/lib/workspace"
import { loadSecurityEvents } from "@/lib/security-events"
import { SecurityAlerts } from "@/components/admin/security-alerts"

export const metadata: Metadata = { title: "Clients and access" }

export default async function AdminPage() {
  const ctx = await getActiveContext()
  // Not-found rather than forbidden, so the page isn't advertised to clients.
  if (!ctx?.profile.isPlatformAdmin) notFound()
  const db = await createSupabaseServerClient()
  if (!db) notFound()
  const { data, error } = await db.rpc("cov_admin_clients")
  const rows: AdminUserRow[] = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    userId: String(r.user_id),
    email: String(r.email),
    fullName: (r.full_name as string | null) ?? null,
    company: (r.company as string | null) ?? null,
    status: r.status as AdminUserRow["status"],
    isPlatformAdmin: Boolean(r.is_platform_admin),
    emailConfirmed: Boolean(r.email_confirmed),
    createdAt: String(r.created_at),
    lastSignIn: (r.last_sign_in as string | null) ?? null,
    facilities: Number(r.facilities ?? 0),
    covenants: Number(r.covenants ?? 0),
  }))
  const security = await loadSecurityEvents(7)
  return <AdminClient rows={rows} requireApproval={ctx.platform.requireApproval} currentUserId={ctx.user.id} loadError={error?.message ?? null} alerts={<SecurityAlerts events={security.events} error={security.error} secretMissing={rateSecretMissingInProduction()} />} />
}
