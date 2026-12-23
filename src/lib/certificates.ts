// Builds a compliance certificate: the frozen results for one facility and
// test date, plus a fingerprint of every input behind them. The fingerprint is
// checked again at approval, so a certificate can't be approved on figures
// that changed after it was prepared.

import { createHash } from "node:crypto"
import { runTest } from "@/lib/covenants/engine"
import { covenantTitle } from "@/lib/covenants/format"
import { getWorkspaceData, type CertificateSnapshot } from "@/lib/data"
import { effectiveWatchBuffer } from "@/lib/workspace"
import type { FinancialPeriod } from "@/lib/covenants/types"

export function hashInputs(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex")
}

/**
 * Builds the certificate snapshot and the fingerprint of every input behind it.
 * A forward certificate passes the forecast periods and the scenario in `forecast`.
 */
export async function buildCertificate(
  facilityId: string,
  testDate: string,
  forecast?: { periods: FinancialPeriod[]; scenario: string; drivers: Record<string, number>; note: string },
) {
  const data = await getWorkspaceData()
  if (!data) return null
  const facility = data.facilities.find((f) => f.id === facilityId)
  if (!facility) return null
  const borrower = data.borrowers.find((b) => b.id === facility.borrowerId)
  const covenants = data.covenants.filter((c) => c.facilityId === facilityId && c.active)
  const periods: FinancialPeriod[] = forecast ? forecast.periods : data.periods.filter((p) => p.borrowerId === facility.borrowerId)
  const buffer = effectiveWatchBuffer(data.ctx)
  const results = covenants.map((c) => {
    const r = runTest(c, testDate, periods, data.cures, { today: data.today, defaultWatchBufferPct: buffer })
    return { ...r, metric: c.metric, label: covenantTitle(c), clauseReference: c.clauseReference, definition: c.definition }
  })
  const usedIds = new Set(results.flatMap((r) => r.periodIds))
  const used = periods.filter((p) => usedIds.has(p.id))
  const openIssues = used.filter((p) => !p.reviewedAt && (data.issues.get(p.id) ?? []).some((i) => i.severity === "warning")).length
  const snapshot: CertificateSnapshot = {
    facility: { name: facility.name, lender: facility.lender, borrower: borrower?.name ?? "", commitment: facility.commitment, outstanding: facility.outstanding },
    testDate,
    results,
    periods: used.map((p) => ({ id: p.id, periodEnd: p.periodEnd, periodMonths: p.periodMonths, isProjection: p.isProjection, source: p.source, values: p.values, adjustments: p.adjustments ?? [] })),
    openIssues,
    preparedFor: data.ctx.clientName,
    disclaimer: data.ctx.app.certificateDisclaimer,
    signatory: { name: data.ctx.signatoryName, title: data.ctx.signatoryTitle },
    ...(forecast ? { forecast: { scenario: forecast.scenario, drivers: forecast.drivers, note: forecast.note } } : {}),
  }
  // Earlier cures decide this test too: whether a cure here is within the
  // limit, and which earlier EBITDA cures still count as deemed EBITDA
  // (COV-01). So the fingerprint covers every cure up to the test date and the
  // periods behind each carried cure.
  const carriedIds = new Set(results.flatMap((r) => (r.carriedCures ?? []).flatMap((c) => c.periodIds)))
  const carriedPeriods = periods.filter((p) => carriedIds.has(p.id) && !usedIds.has(p.id))
  const fingerprint = hashInputs({
    covenants: covenants.map((c) => ({ ...c })),
    cures: data.cures.filter((k) => covenants.some((c) => c.id === k.covenantId) && k.testDate <= testDate),
    periods: [...used, ...carriedPeriods].map((p) => ({ id: p.id, end: p.periodEnd, m: p.periodMonths, v: p.values, proj: p.isProjection, adj: p.adjustments ?? [] })),
    ...(forecast ? { scenario: forecast.scenario, drivers: forecast.drivers } : {}),
  })
  return { snapshot, fingerprint, data, usedProjection: used.some((p) => p.isProjection), allAvailable: results.every((r) => r.status !== "not_available" && r.status !== "upcoming") }
}
