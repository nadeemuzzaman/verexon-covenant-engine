// Loads what certificateDeadlines needs beyond the workspace data: the
// certificates already prepared, read with the signed-in user's own access.

import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { certificateDeadlines, type Deadline, type DeadlineCertificate } from "@/lib/covenants/deadlines"
import type { WorkspaceData } from "@/lib/data"

export async function loadDeadlines(data: WorkspaceData): Promise<Deadline[]> {
  if (!data.facilities.some((f) => f.certDueDays)) return []
  const db = await createSupabaseServerClient()
  if (!db) return []
  const { data: rows } = await db.from("cov_certificates").select("facility_id, test_date, status, kind, submitted_at")
  const certs: DeadlineCertificate[] = (rows ?? []).map((r: Record<string, unknown>) => ({
    facilityId: String(r.facility_id),
    testDate: String(r.test_date).slice(0, 10),
    status: r.status as DeadlineCertificate["status"],
    kind: r.kind === "forecast" ? "forecast" : "compliance",
    submittedAt: typeof r.submitted_at === "string" ? r.submitted_at : null,
  }))
  return certificateDeadlines(data.facilities, data.covenants, certs, data.today)
}
