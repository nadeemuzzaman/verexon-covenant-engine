// Loads the workspace's information undertakings and their deliveries, read
// with the signed-in user's own access (RLS keeps them to the workspace).

import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { obligationItems, type Obligation, type ObligationDelivery, type ObligationFrequency, type ObligationItem } from "@/lib/covenants/obligations"
import type { WorkspaceData } from "@/lib/data"

export type ObligationsData = { obligations: Obligation[]; deliveries: ObligationDelivery[] }

export async function loadObligations(facilityId?: string): Promise<ObligationsData> {
  const db = await createSupabaseServerClient()
  if (!db) return { obligations: [], deliveries: [] }
  let q = db.from("cov_obligations").select("id, facility_id, label, frequency, first_period_end, due_days, clause_reference, active").order("created_at")
  if (facilityId) q = q.eq("facility_id", facilityId)
  const { data: rows, error } = await q
  if (error || !rows?.length) return { obligations: [], deliveries: [] }
  const obligations: Obligation[] = rows.map((r: Record<string, unknown>) => ({
    id: String(r.id),
    facilityId: String(r.facility_id),
    label: String(r.label),
    frequency: r.frequency as ObligationFrequency,
    firstPeriodEnd: String(r.first_period_end).slice(0, 10),
    dueDays: Number(r.due_days),
    clauseReference: typeof r.clause_reference === "string" ? r.clause_reference : null,
    active: r.active !== false,
  }))
  const { data: dRows } = await db
    .from("cov_obligation_deliveries")
    .select("id, obligation_id, period_end, delivered_on, note")
    .in("obligation_id", obligations.map((o) => o.id))
  const deliveries: ObligationDelivery[] = (dRows ?? []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    obligationId: String(r.obligation_id),
    periodEnd: String(r.period_end).slice(0, 10),
    deliveredOn: String(r.delivered_on).slice(0, 10),
    note: typeof r.note === "string" ? r.note : null,
  }))
  return { obligations, deliveries }
}

export async function loadObligationItems(data: WorkspaceData): Promise<ObligationItem[]> {
  const { obligations, deliveries } = await loadObligations()
  return obligationItems(obligations, deliveries, data.facilities, data.today)
}
