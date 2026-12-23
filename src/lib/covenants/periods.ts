// Period arithmetic: month-end dates, last-twelve-months (LTM) totals and
// point-in-time balances. Works on any mix of monthly, quarterly, half-year
// and annual periods without double counting, and says exactly what is
// missing when twelve months can't be covered.

import type { BalanceField, FinancialPeriod, FlowField } from "./types"

/** Months since year 0 for a YYYY-MM-DD date (day ignored). */
export function monthIndex(iso: string): number {
  const [y, m] = iso.slice(0, 10).split("-").map(Number)
  return y * 12 + (m - 1)
}

/** Last calendar day of the month with the given index, as YYYY-MM-DD. */
export function monthEndFromIndex(idx: number): string {
  const y = Math.floor(idx / 12)
  const m = idx - y * 12 // 0-based
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return `${String(y).padStart(4, "0")}-${String(m + 1).padStart(2, "0")}-${String(last).padStart(2, "0")}`
}

/** Normalises any date in a month to that month's last day. */
export function toMonthEnd(iso: string): string {
  return monthEndFromIndex(monthIndex(iso))
}

/** A date as readers see it in messages, e.g. 31 Mar 2026. */
export function readableDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
}

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

export function addMonths(iso: string, months: number): string {
  return monthEndFromIndex(monthIndex(iso) + months)
}

export function formatPeriodLabel(periodEnd: string, months: number): string {
  const d = new Date(`${periodEnd}T00:00:00Z`)
  const mon = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" })
  const y = d.getUTCFullYear()
  if (months === 12) return `FY to ${mon} ${y}`
  if (months === 1) return `${mon} ${y}`
  return `${months}m to ${mon} ${y}`
}

export type LtmResult = {
  /** Sum of the field over the twelve months, or null when it can't be built. */
  value: number | null
  periods: FinancialPeriod[]
  /** Reason it couldn't be built, in plain words. */
  missing: string | null
  mixedLengths: boolean
}

/**
 * Picks non-overlapping periods that exactly cover the twelve months ending at
 * testDate. Actual figures win over projections for the same months (COV-29):
 * a projection is used only for months no actual period can cover. Among
 * periods of the same kind the longest that fits is preferred. A blank value in
 * any chosen period makes the total unavailable (missing is never treated as zero).
 */
export function selectLtmPeriods(periods: FinancialPeriod[], testDate: string): { chosen: FinancialPeriod[]; gapAt: string | null } {
  const byEnd = new Map<number, FinancialPeriod[]>()
  for (const p of periods) {
    const k = monthIndex(p.periodEnd)
    const list = byEnd.get(k) ?? []
    list.push(p)
    byEnd.set(k, list)
  }
  for (const list of byEnd.values()) list.sort((a, b) => Number(a.isProjection) - Number(b.isProjection) || b.periodMonths - a.periodMonths)

  // Depth-first search in preference order: the first full cover found uses
  // the fewest projected months the data allows. Inputs are a handful of
  // periods, so the search is small.
  let best: { chosen: FinancialPeriod[]; projectedMonths: number } | null = null
  const walk = (cursor: number, remaining: number, chosen: FinancialPeriod[], projectedMonths: number) => {
    if (best && projectedMonths >= best.projectedMonths) return
    if (remaining === 0) {
      best = { chosen: [...chosen], projectedMonths }
      return
    }
    for (const p of (byEnd.get(cursor) ?? []).filter((x) => x.periodMonths <= remaining)) {
      chosen.push(p)
      walk(cursor - p.periodMonths, remaining - p.periodMonths, chosen, projectedMonths + (p.isProjection ? p.periodMonths : 0))
      chosen.pop()
      if (best && (best as { projectedMonths: number }).projectedMonths === 0) return
    }
  }
  walk(monthIndex(testDate), 12, [], 0)
  if (best) return { chosen: (best as { chosen: FinancialPeriod[] }).chosen, gapAt: null }

  // No full cover: report the first gap on the preferred path.
  let cursor = monthIndex(testDate)
  let remaining = 12
  const chosen: FinancialPeriod[] = []
  while (remaining > 0) {
    const pick = (byEnd.get(cursor) ?? []).find((p) => p.periodMonths <= remaining)
    if (!pick) return { chosen, gapAt: monthEndFromIndex(cursor) }
    chosen.push(pick)
    remaining -= pick.periodMonths
    cursor -= pick.periodMonths
  }
  return { chosen, gapAt: null }
}

export function ltm(periods: FinancialPeriod[], testDate: string, field: FlowField): LtmResult {
  const { chosen, gapAt } = selectLtmPeriods(periods, testDate)
  const mixedLengths = new Set(chosen.map((p) => p.periodMonths)).size > 1
  if (gapAt) {
    return {
      value: null,
      periods: chosen,
      missing: `No period ending ${readableDate(gapAt)} to complete the twelve months to ${readableDate(testDate)}.`,
      mixedLengths,
    }
  }
  let total = 0
  for (const p of chosen) {
    const v = p.values[field]
    if (v === null || v === undefined || !Number.isFinite(v)) {
      return { value: null, periods: chosen, missing: `${fieldLabel(field)} is blank for the period ending ${readableDate(p.periodEnd)}.`, mixedLengths }
    }
    total += v
  }
  return { value: total, periods: chosen, missing: null, mixedLengths }
}

/** Balance at the test date: from any period that ends on that month. */
export function pointBalance(periods: FinancialPeriod[], testDate: string, field: BalanceField): { value: number | null; period: FinancialPeriod | null; missing: string | null } {
  const idx = monthIndex(testDate)
  // Actual balances win over projected ones at the same date (COV-29).
  const at = periods.filter((p) => monthIndex(p.periodEnd) === idx).sort((a, b) => Number(a.isProjection) - Number(b.isProjection) || a.periodMonths - b.periodMonths)
  if (at.length === 0) return { value: null, period: null, missing: `No balance sheet at ${readableDate(testDate)}.` }
  // Prefer a period whose value is filled.
  const withValue = at.find((p) => p.values[field] !== null && p.values[field] !== undefined && Number.isFinite(p.values[field] as number))
  if (!withValue) return { value: null, period: at[0], missing: `${fieldLabel(field)} is blank at ${readableDate(testDate)}.` }
  return { value: withValue.values[field] as number, period: withValue, missing: null }
}

export const FIELD_LABELS: Record<FlowField | BalanceField, string> = {
  revenue: "Revenue",
  ebitda: "EBITDA (reported)",
  ebitda_addbacks: "EBITDA adjustments permitted by the facility",
  interest_expense: "Interest expense",
  scheduled_principal: "Scheduled principal repayments",
  lease_payments: "Lease and rent payments",
  taxes_paid: "Cash taxes paid",
  capex: "Capital expenditure",
  cash: "Cash and cash equivalents",
  total_debt: "Total financial debt",
  current_assets: "Current assets",
  current_liabilities: "Current liabilities",
  total_equity: "Total equity (net worth)",
  intangible_assets: "Intangible assets and goodwill",
}

export function fieldLabel(f: FlowField | BalanceField): string {
  return FIELD_LABELS[f]
}
