// Display helpers for covenant values. Ratios read "2.70x"; amounts use the
// workspace's money formatter (always US dollars).

import { METRIC_LABELS } from "./metrics-labels"
import type { MetricKey, TestStatus } from "./types"
import { NOT_MEANINGFUL } from "@/lib/financial-format"

export function fmtRatio(v: number | null | undefined, digits = 2): string {
  return typeof v === "number" && Number.isFinite(v) ? `${v.toFixed(digits)}x` : NOT_MEANINGFUL
}

export function fmtPct(v: number | null | undefined, digits = 0): string {
  return typeof v === "number" && Number.isFinite(v) ? `${(v * 100).toFixed(digits)}%` : NOT_MEANINGFUL
}

export function fmtMetric(metric: MetricKey, v: number | null | undefined, money: (n: number | null | undefined) => string): string {
  return METRIC_LABELS[metric].kind === "ratio" ? fmtRatio(v) : money(v)
}

export function thresholdText(metric: MetricKey, threshold: number, money: (n: number | null | undefined) => string): string {
  const def = METRIC_LABELS[metric]
  return `${def.operator === "max" ? "Max" : "Min"} ${fmtMetric(metric, threshold, money)}`
}

export function covenantTitle(c: { metric: MetricKey; label: string | null }): string {
  return c.label?.trim() || METRIC_LABELS[c.metric].name
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "Not set"
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86400000)
}

/** Tailwind classes for a status, using the meaning tokens only. */
export const STATUS_TONE: Record<TestStatus, string> = {
  pass: "border-positive/40 bg-positive/10 text-positive",
  cured: "border-positive/40 bg-positive/10 text-positive",
  watch: "border-warning/40 bg-warning/10 text-warning",
  breach: "border-negative/50 bg-negative/10 text-negative",
  waived: "border-border bg-muted text-muted-foreground",
  not_available: "border-warning/40 bg-transparent text-warning",
  upcoming: "border-border bg-transparent text-muted-foreground",
}
