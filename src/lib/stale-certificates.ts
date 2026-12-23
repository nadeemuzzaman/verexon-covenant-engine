// Approved compliance certificates whose stored results no longer match a
// fresh calculation of the same figures (COV-R3-04), for example after a
// correction to the engine's cure or definition rules. Each one should be
// withdrawn and reissued with a note to the lender.
//
// Server only (anti-cloning): runs the covenant engine.
import "server-only"

import { runTest } from "@/lib/covenants/engine"
import { compareResults, type StaleLine, type StoredResult } from "@/lib/stale-compare"
import { effectiveWatchBuffer } from "@/lib/workspace"
import type { Certificate, WorkspaceData } from "@/lib/data"

export type StaleCertificate = { id: string; facilityId: string; facilityName: string; testDate: string; sent: boolean; lines: StaleLine[] }

export function staleCertificates(data: WorkspaceData, certs: Certificate[]): StaleCertificate[] {
  const buffer = effectiveWatchBuffer(data.ctx)
  const out: StaleCertificate[] = []
  for (const cert of certs) {
    if (cert.kind !== "compliance" || cert.status !== "approved") continue
    const facility = data.facilities.find((f) => f.id === cert.facilityId)
    if (!facility) continue
    const periods = data.periods.filter((p) => p.borrowerId === facility.borrowerId)
    const testDate = cert.testDate.slice(0, 10)
    const stored: StoredResult[] = (cert.snapshot.results ?? []).map((r) => ({ covenantId: r.covenantId, label: r.label, metric: r.metric, status: r.status, value: r.value }))
    const lines = compareResults(stored, (covenantId) => {
      const c = data.covenants.find((x) => x.id === covenantId)
      if (!c) return null
      const r = runTest(c, testDate, periods, data.cures, { today: data.today, defaultWatchBufferPct: buffer })
      return { status: r.status, value: r.value }
    })
    if (lines.length) out.push({ id: cert.id, facilityId: cert.facilityId, facilityName: facility.name, testDate, sent: cert.submittedAt !== null, lines })
  }
  return out
}
