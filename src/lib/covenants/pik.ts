/**
 * Payment-in-kind (PIK) interest (feature I11): interest added to the amount
 * owed instead of paid in cash, compounding at the facility's frequency.
 * Pure functions: tested in pik.test.ts.
 */

export type PikCompounding = "monthly" | "quarterly" | "semi_annual" | "annual"

export const PIK_COMPOUNDING_LABEL: Record<PikCompounding, string> = {
  monthly: "monthly",
  quarterly: "quarterly",
  semi_annual: "every six months",
  annual: "yearly",
}

const PER_YEAR: Record<PikCompounding, number> = { monthly: 12, quarterly: 4, semi_annual: 2, annual: 1 }

export type PikTerms = { outstanding: number | null; pikRatePct: number | null; pikCompounding: PikCompounding }

/** Amount owed on `to`, starting from `outstanding` on `from`, with PIK added. Unchanged without PIK or for past dates. */
export function accreted(t: PikTerms, from: string, to: string): number | null {
  if (t.outstanding === null) return null
  if (!t.pikRatePct || t.pikRatePct <= 0 || to <= from) return t.outstanding
  const years = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / (365 * 86_400_000)
  const n = PER_YEAR[t.pikCompounding] ?? 4
  return t.outstanding * Math.pow(1 + t.pikRatePct / 100 / n, n * years)
}

/** PIK interest expected to be added over the next twelve months. */
export function pikNext12m(t: PikTerms, today: string): number {
  if (!t.pikRatePct || t.outstanding === null) return 0
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCFullYear(d.getUTCFullYear() + 1)
  return (accreted(t, today, d.toISOString().slice(0, 10)) ?? 0) - t.outstanding
}
