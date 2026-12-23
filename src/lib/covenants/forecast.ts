// Forward covenant headroom (F13).
//
// Builds quarterly projected periods from a borrower's latest twelve months of
// actual figures and a small set of scenario drivers, the same kind of drivers
// CFO Suite's scenario planner uses (revenue growth, margin, cost of capex and
// tax), extended with the debt-side drivers a covenant test needs (interest
// rate, scheduled principal, leases). The projected periods then go through
// the same covenant engine as actuals, so forward headroom and today's results
// are calculated the same way. Pure functions; no database access.

// Server only (anti-cloning, audit CFO-06).
import "server-only"
import { addMonths, selectLtmPeriods } from "./periods"
import type { FinancialField, FinancialPeriod } from "./types"

export type Drivers = {
  quarters: number
  /** Revenue growth per quarter, percent. */
  revenueGrowthPct: number
  /** EBITDA as a percent of revenue. */
  ebitdaMarginPct: number
  capexPctRevenue: number
  cashTaxPctEbitda: number
  /** Interest rate on debt, percent a year. */
  interestRatePct: number
  principalPerQuarter: number
  leasePerQuarter: number
  /**
   * Payment-in-kind interest, percent a year of total debt, compounding
   * quarterly (COV-14). It is added to debt each quarter instead of being paid,
   * so it reduces no cash. Defaults from the borrower's PIK facilities.
   */
  pikRatePct: number
}

export const DRIVER_KEYS: (keyof Drivers)[] = [
  "quarters", "revenueGrowthPct", "ebitdaMarginPct", "capexPctRevenue", "cashTaxPctEbitda", "interestRatePct", "pikRatePct", "principalPerQuarter", "leasePerQuarter",
]

/** The facility terms the forecast needs to default its PIK driver. */
export type PikFacility = { outstanding: number | null; pikRatePct: number | null; status?: string }

export const PRESETS = {
  base: { name: "Base case", growthShift: 0, marginShift: 0, note: "Recent trend carried forward." },
  downside: { name: "Downside", growthShift: -3, marginShift: -3, note: "Revenue growth 3 points a quarter below trend and EBITDA margin 3 points lower." },
  severe: { name: "Severe downside", growthShift: -6, marginShift: -6, note: "Revenue growth 6 points a quarter below trend and EBITDA margin 6 points lower." },
} as const
export type PresetKey = keyof typeof PRESETS

export type Baseline = {
  lastActual: string
  ltm: { revenue: number; ebitda: number; capex: number; taxes: number; interest: number; principal: number; leases: number }
  balances: { cash: number; debt: number; currentAssets: number | null; currentLiabilities: number | null; equity: number | null; intangibles: number | null }
  drivers: Drivers
  /** Plain-words notes on how each default was set. */
  notes: string[]
}

const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null)
const round = (v: number, dp = 1) => Math.round(v * 10 ** dp) / 10 ** dp
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

function ltmSum(chosen: FinancialPeriod[], f: FinancialField): number | null {
  let t = 0
  for (const p of chosen) {
    const v = num(p.values[f])
    if (v === null) return null
    t += v
  }
  return t
}

/** The forecast's starting point: the latest twelve months of actual figures. */
export function baseline(periods: FinancialPeriod[], facilities: PikFacility[] = []): Baseline | { error: string } {
  const actuals = periods.filter((p) => !p.isProjection).sort((a, b) => a.periodEnd.localeCompare(b.periodEnd))
  if (!actuals.length) return { error: "Add at least twelve months of actual figures first." }
  const last = actuals[actuals.length - 1]
  const sel = selectLtmPeriods(actuals, last.periodEnd)
  if (sel.gapAt) return { error: `The latest twelve months of actual figures are incomplete: nothing covers the period ending ${sel.gapAt}.` }
  const revenue = ltmSum(sel.chosen, "revenue")
  const ebitda = ltmSum(sel.chosen, "ebitda")
  if (revenue === null || ebitda === null) return { error: "Revenue and EBITDA are needed for each of the latest twelve months to build a forecast." }
  if (revenue <= 0) return { error: "Revenue over the latest twelve months is zero or negative, so a margin-based forecast can't be built." }
  const opt = (f: FinancialField) => ltmSum(sel.chosen, f) ?? 0
  const ltm = { revenue, ebitda, capex: opt("capex"), taxes: opt("taxes_paid"), interest: opt("interest_expense"), principal: opt("scheduled_principal"), leases: opt("lease_payments") }
  const balances = {
    cash: num(last.values.cash) ?? 0,
    debt: num(last.values.total_debt) ?? 0,
    currentAssets: num(last.values.current_assets),
    currentLiabilities: num(last.values.current_liabilities),
    equity: num(last.values.total_equity),
    intangibles: num(last.values.intangible_assets),
  }
  const notes: string[] = []

  // Trend: year-on-year revenue growth where the prior twelve months exist.
  let growthQ = 0
  const prior = selectLtmPeriods(actuals, addMonths(last.periodEnd, -12))
  const priorRevenue = prior.gapAt ? null : ltmSum(prior.chosen, "revenue")
  if (priorRevenue && priorRevenue > 0) {
    const yoy = revenue / priorRevenue - 1
    growthQ = (Math.pow(1 + yoy, 1 / 4) - 1) * 100
    if (growthQ > 10 || growthQ < -10) notes.push(`Recent revenue trend is ${round(growthQ)}% a quarter; the default is held to 10% either way.`)
    growthQ = clamp(growthQ, -10, 10)
    notes.push("Revenue growth starts from the year-on-year trend.")
  } else {
    notes.push("Fewer than two years of actuals, so revenue growth starts at 0%.")
  }
  const rate = balances.debt > 0 ? (ltm.interest / balances.debt) * 100 : 0
  // PIK accretes on the PIK facilities only; as a driver it is a rate on total
  // debt, so the default weights each facility's PIK rate by its outstanding.
  const pikAccrual = facilities
    .filter((f) => f.status !== "repaid" && (f.pikRatePct ?? 0) > 0 && (f.outstanding ?? 0) > 0)
    .reduce((sum, f) => sum + (f.outstanding as number) * ((f.pikRatePct as number) / 100), 0)
  const pik = balances.debt > 0 ? (pikAccrual / balances.debt) * 100 : 0
  if (pik > 0) notes.push("PIK interest starts from the PIK facilities' rates, weighted by their outstanding amounts.")
  return {
    lastActual: last.periodEnd,
    ltm,
    balances,
    notes,
    drivers: {
      quarters: 6,
      revenueGrowthPct: round(growthQ),
      ebitdaMarginPct: round((ebitda / revenue) * 100),
      capexPctRevenue: round((ltm.capex / revenue) * 100),
      cashTaxPctEbitda: ebitda > 0 ? round(clamp((ltm.taxes / ebitda) * 100, 0, 60)) : 0,
      interestRatePct: round(clamp(rate, 0, 40), 2),
      pikRatePct: round(clamp(pik, 0, 40), 2),
      principalPerQuarter: Math.round(ltm.principal / 4),
      leasePerQuarter: Math.round(ltm.leases / 4),
    },
  }
}

export function applyPreset(d: Drivers, key: PresetKey): Drivers {
  const p = PRESETS[key]
  return { ...d, revenueGrowthPct: round(d.revenueGrowthPct + p.growthShift), ebitdaMarginPct: round(d.ebitdaMarginPct + p.marginShift) }
}

/** Reads drivers from stored JSON or a form, falling back to the defaults. */
export function readDrivers(raw: unknown, fallback: Drivers): Drivers {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const out = { ...fallback }
  for (const k of DRIVER_KEYS) {
    const v = Number(o[k])
    if (o[k] !== undefined && o[k] !== null && o[k] !== "" && Number.isFinite(v)) out[k] = v
  }
  out.quarters = clamp(Math.round(out.quarters), 1, 12)
  return out
}

/** Checks a set of drivers; returns problems in plain words. */
export function validateDrivers(d: Drivers): string[] {
  const e: string[] = []
  if (d.revenueGrowthPct < -50 || d.revenueGrowthPct > 50) e.push("Revenue growth per quarter must be between -50% and 50%.")
  if (d.ebitdaMarginPct < -100 || d.ebitdaMarginPct > 100) e.push("EBITDA margin must be between -100% and 100%.")
  if (d.capexPctRevenue < 0 || d.capexPctRevenue > 100) e.push("Capex must be between 0% and 100% of revenue.")
  if (d.cashTaxPctEbitda < 0 || d.cashTaxPctEbitda > 100) e.push("Cash taxes must be between 0% and 100% of EBITDA.")
  if (d.interestRatePct < 0 || d.interestRatePct > 50) e.push("The interest rate must be between 0% and 50% a year.")
  if (d.pikRatePct < 0 || d.pikRatePct > 50) e.push("The PIK interest rate must be between 0% and 50% a year.")
  if (d.principalPerQuarter < 0 || d.leasePerQuarter < 0) e.push("Principal and lease payments can't be negative.")
  return e
}

/** Quarterly projected periods after the last actual period. */
export function project(base: Baseline, d: Drivers, borrowerId: string): FinancialPeriod[] {
  const out: FinancialPeriod[] = []
  let revenue = base.ltm.revenue / 4
  let debt = base.balances.debt
  let cash = base.balances.cash
  let ca = base.balances.currentAssets
  let equity = base.balances.equity
  for (let q = 1; q <= d.quarters; q++) {
    revenue = revenue * (1 + d.revenueGrowthPct / 100)
    const ebitda = revenue * (d.ebitdaMarginPct / 100)
    const capex = Math.max(0, revenue * (d.capexPctRevenue / 100))
    const taxes = Math.max(0, ebitda * (d.cashTaxPctEbitda / 100))
    const interest = Math.max(0, debt * (d.interestRatePct / 100) / 4)
    // PIK (COV-14): accrues on the opening debt and is added to it; no cash moves.
    const pik = Math.max(0, debt * ((d.pikRatePct ?? 0) / 100) / 4)
    const principal = Math.min(Math.max(0, d.principalPerQuarter), Math.max(0, debt))
    const leases = Math.max(0, d.leasePerQuarter)
    const flow = ebitda - taxes - capex - interest - principal - leases
    debt += pik - principal
    cash += flow
    if (ca !== null) ca += flow
    // Capex stands in for depreciation, so retained profit is EBITDA less interest, tax and capex.
    if (equity !== null) equity += ebitda - interest - pik - taxes - capex
    const end = addMonths(base.lastActual, 3 * q)
    out.push({
      id: `forecast-${end}`,
      borrowerId,
      periodEnd: end,
      periodMonths: 3,
      isProjection: true,
      source: "manual",
      issues: [],
      reviewedAt: null,
      adjustments: [],
      values: {
        revenue: Math.round(revenue),
        ebitda: Math.round(ebitda),
        ebitda_addbacks: null,
        // Finance charges in the accounts include PIK, as in the actual figures.
        interest_expense: Math.round(interest + pik),
        scheduled_principal: Math.round(principal),
        lease_payments: Math.round(leases),
        taxes_paid: Math.round(taxes),
        capex: Math.round(capex),
        cash: Math.round(cash),
        total_debt: Math.round(debt),
        current_assets: ca === null ? null : Math.round(ca),
        current_liabilities: base.balances.currentLiabilities,
        total_equity: equity === null ? null : Math.round(equity),
        intangible_assets: base.balances.intangibles,
      },
    })
  }
  return out
}

export const FORECAST_NOTE =
  "Quarterly forecast from the latest twelve months of actual figures. Cash moves by EBITDA less cash taxes, capex, cash interest, scheduled principal and lease payments; PIK interest is added to debt each quarter and counted in interest expense, not paid in cash; working capital, other liabilities and intangibles are held flat; capex stands in for depreciation in retained profit."
