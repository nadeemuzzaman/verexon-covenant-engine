// Pure comparison of a stored certificate's results with a fresh calculation
// (COV-R3-04). Safe on server and client; the engine run lives in
// stale-certificates.ts (server only).

import type { MetricKey, TestStatus } from "@/lib/covenants/types"

export type StoredResult = { covenantId: string; label: string; metric: MetricKey; status: TestStatus; value: number | null }
export type FreshResult = { status: TestStatus; value: number | null } | null

export type StaleLine = {
  label: string
  metric: MetricKey
  storedStatus: TestStatus
  storedValue: number | null
  /** Null when the covenant no longer exists. */
  freshStatus: TestStatus | null
  freshValue: number | null
}

/** Values differ beyond floating-point noise. */
export function valueChanged(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a !== b
  return Math.abs(a - b) > 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
}

/**
 * The covenant results on a certificate that a fresh calculation no longer
 * gives: a different status or value, or a covenant that has since been
 * deleted. Empty when the certificate still matches.
 */
export function compareResults(stored: StoredResult[], fresh: (covenantId: string) => FreshResult): StaleLine[] {
  const lines: StaleLine[] = []
  for (const r of stored) {
    const now = fresh(r.covenantId)
    if (now && now.status === r.status && !valueChanged(r.value, now.value)) continue
    lines.push({ label: r.label, metric: r.metric, storedStatus: r.status, storedValue: r.value, freshStatus: now?.status ?? null, freshValue: now?.value ?? null })
  }
  return lines
}

/** A note the borrower can send with the reissued certificate. */
export function reissueNote(testDateText: string): string {
  return `The compliance certificate for the test date ${testDateText} is being reissued. A recalculation of the same figures under the agreement's definitions gives different results from the certificate sent earlier; the corrected certificate replaces it.`
}
