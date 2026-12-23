/**
 * Drill-down from a covenant figure to the input rows behind it (design spec
 * 13.1 item 8). It re-runs the engine's own period selection on the periods
 * the result used, so the rows always add up to the figure shown.
 */

// Server only (anti-cloning, audit CFO-06).
import "server-only"
import { pointBalance, selectLtmPeriods } from "./periods"
import type { Component, FinancialPeriod, TestResult } from "./types"

export type SourceRow = {
  periodId: string
  periodEnd: string
  periodMonths: number
  isProjection: boolean
  source: FinancialPeriod["source"]
  reviewed: boolean
  value: number | null
}

export type SourceTrail = { rows: SourceRow[]; total: number | null; basis: "ltm" | "point" }

const toRow = (p: FinancialPeriod, field: NonNullable<Component["field"]>): SourceRow => {
  const v = p.values[field]
  return {
    periodId: p.id,
    periodEnd: p.periodEnd,
    periodMonths: p.periodMonths,
    isProjection: p.isProjection,
    source: p.source,
    reviewed: !!p.reviewedAt,
    value: v === null || v === undefined || !Number.isFinite(v) ? null : v,
  }
}

export function sourceTrail(component: Component, result: Pick<TestResult, "testDate" | "periodIds">, periods: FinancialPeriod[]): SourceTrail | null {
  if (!component.field || !component.basis) return null
  const used = new Set(result.periodIds)
  const pool = periods.filter((p) => used.has(p.id))
  if (component.basis === "ltm") {
    const { chosen } = selectLtmPeriods(pool, result.testDate)
    if (!chosen.length) return null
    const rows = [...chosen].sort((a, b) => a.periodEnd.localeCompare(b.periodEnd)).map((p) => toRow(p, component.field!))
    const total = rows.some((r) => r.value === null) ? null : rows.reduce((s, r) => s + (r.value as number), 0)
    return { rows, total, basis: "ltm" }
  }
  const { period } = pointBalance(pool, result.testDate, component.field as Parameters<typeof pointBalance>[2])
  if (!period) return null
  const row = toRow(period, component.field)
  return { rows: [row], total: row.value, basis: "point" }
}

export const SOURCE_LABEL: Record<FinancialPeriod["source"], string> = {
  manual: "Entered",
  upload: "Uploaded",
  cfo_suite: "CFO Suite",
  sample: "Sample",
  forecast: "Forecast",
}
