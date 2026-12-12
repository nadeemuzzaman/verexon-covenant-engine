// Display formatters. Any non-finite input (a ratio over a zero denominator,
// common for pre-revenue companies) renders as "n/m" (not meaningful) rather
// than "NaN", "Infinity" or a fabricated zero.

export const NOT_MEANINGFUL = "n/m"

const ok = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n)

export function fmtCurrency(n: number | null | undefined): string {
  if (!ok(n)) return NOT_MEANINGFUL
  const sign = n < 0 ? "-" : ""
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`
}

export function fmtCurrencyCompact(n: number | null | undefined): string {
  if (!ok(n)) return NOT_MEANINGFUL
  const abs = Math.abs(n)
  const sign = n < 0 ? "-" : ""
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(0)}K`
  return `${sign}$${abs.toFixed(0)}`
}

/** Signed percentage change, e.g. "+4.2%". */
export function fmtPercent(n: number | null | undefined, digits = 1): string {
  if (!ok(n)) return NOT_MEANINGFUL
  const sign = n > 0 ? "+" : ""
  return `${sign}${n.toFixed(digits)}%`
}

/** Unsigned percentage level, e.g. a margin of "42.0%". */
export function fmtPct(n: number | null | undefined, digits = 1): string {
  if (!ok(n)) return NOT_MEANINGFUL
  return `${n.toFixed(digits)}%`
}

export function fmtRatio(n: number | null | undefined, digits = 2): string {
  if (!ok(n)) return NOT_MEANINGFUL
  return `${n.toFixed(digits)}x`
}

export function fmtDays(n: number | null | undefined): string {
  if (!ok(n)) return NOT_MEANINGFUL
  return `${n.toFixed(0)} days`
}

export function fmtMonths(n: number | null | undefined): string {
  if (!ok(n)) return NOT_MEANINGFUL
  return n >= 120 ? "120+ months" : `${n.toFixed(1)} months`
}

/** Percentage change; NaN when the base is zero (renders as n/m). */
export function pctChange(current: number, prior: number): number {
  if (prior === 0) return Number.NaN
  return ((current - prior) / Math.abs(prior)) * 100
}

export function isFiniteNumber(n: number | null | undefined): n is number {
  return ok(n)
}
