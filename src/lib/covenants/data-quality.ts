// Data checks on financial inputs. Assumes figures may have been prepared in a
// hurry or by someone new to covenant reporting. Every check flags with the
// reason and where to fix it; nothing here changes a figure.

// Server only (anti-cloning, audit CFO-06).
import "server-only"
import { METRICS } from "./metrics"
import { fieldLabel, monthEndFromIndex, monthIndex, readableDate } from "./periods"
import type { Covenant, DataIssue, FinancialField, FinancialPeriod } from "./types"

const has = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v)

/** Fields the borrower's active covenants need. */
export function requiredFields(covenants: Pick<Covenant, "metric" | "active">[]): FinancialField[] {
  const set = new Set<FinancialField>()
  for (const c of covenants) {
    if (!c.active) continue
    const def = METRICS[c.metric]
    for (const f of def.flows) if (f !== "ebitda_addbacks") set.add(f)
    for (const b of def.balances) set.add(b)
  }
  return [...set]
}

/** Checks one period on its own and against the borrower's other periods. */
export function checkPeriod(p: FinancialPeriod, all: FinancialPeriod[], required: FinancialField[]): DataIssue[] {
  const v = p.values
  const out: DataIssue[] = []
  const where = `the period ending ${readableDate(p.periodEnd)}`

  for (const f of required) {
    if (!has(v[f])) {
      out.push({
        code: "missing_required",
        severity: "warning",
        field: f,
        message: `${fieldLabel(f)} is blank in ${where}, and an active covenant needs it.`,
        fix: "Enter the figure, or 0 if there was none. Blank is never read as zero.",
      })
    }
  }

  for (const f of ["interest_expense", "scheduled_principal", "lease_payments", "taxes_paid", "capex"] as const) {
    if (has(v[f]) && (v[f] as number) < 0) {
      out.push({
        code: "negative_outflow",
        severity: "warning",
        field: f,
        message: `${fieldLabel(f)} is negative in ${where}. Covenant inputs take cash outflows as positive numbers.`,
        fix: "Check the sign in the source file. If it is a refund or reversal, keep it and add a note when you review.",
      })
    }
  }
  if (has(v.cash) && v.cash < 0) {
    out.push({ code: "negative_cash", severity: "warning", field: "cash", message: `Cash is negative in ${where}.`, fix: "An overdraft usually belongs in debt, not as negative cash." })
  }
  if (has(v.total_debt) && v.total_debt < 0) {
    out.push({ code: "negative_debt", severity: "warning", field: "total_debt", message: `Total debt is negative in ${where}.`, fix: "Debt is a balance owed; enter it as a positive number." })
  }
  if (has(v.revenue) && v.revenue < 0) {
    out.push({ code: "negative_revenue", severity: "warning", field: "revenue", message: `Revenue is negative in ${where}.`, fix: "Check for a sign flip in the export." })
  }
  if (has(v.revenue) && has(v.ebitda) && v.revenue > 0 && v.ebitda > v.revenue) {
    out.push({ code: "ebitda_above_revenue", severity: "warning", field: "ebitda", message: `EBITDA is higher than revenue in ${where}.`, fix: "This usually means a one-off gain is included or revenue is net of something. Check both figures." })
  }
  if (has(v.ebitda) && has(v.ebitda_addbacks) && v.ebitda > 0 && v.ebitda_addbacks / v.ebitda > 0.25) {
    out.push({
      code: "high_addbacks",
      severity: "warning",
      field: "ebitda_addbacks",
      message: `EBITDA adjustments are ${Math.round((v.ebitda_addbacks / v.ebitda) * 100)}% of reported EBITDA in ${where}.`,
      fix: "Lenders often cap adjustments at 15% to 25% of EBITDA. Confirm each item is permitted by the facility agreement.",
    })
  }
  if (has(v.current_assets) && has(v.current_liabilities) && v.current_liabilities === 0 && v.current_assets > 0) {
    out.push({ code: "zero_current_liabilities", severity: "warning", field: "current_liabilities", message: `Current liabilities are zero in ${where}.`, fix: "Most businesses have payables or accruals. Check the figure was captured." })
  }
  if (has(v.cash) && has(v.current_assets) && v.cash > v.current_assets) {
    out.push({ code: "cash_above_current_assets", severity: "warning", field: "cash", message: `Cash is larger than current assets in ${where}.`, fix: "Cash is part of current assets. One of the two figures is wrong." })
  }
  if (has(v.total_debt) && has(v.interest_expense) && v.total_debt > 0) {
    const annualised = (v.interest_expense * 12) / p.periodMonths
    const rate = annualised / v.total_debt
    if (rate > 0.25 || (rate < 0.005 && v.interest_expense >= 0)) {
      out.push({
        code: "implausible_interest_rate",
        severity: "warning",
        field: "interest_expense",
        message: `Interest implies an annual rate of ${(rate * 100).toFixed(1)}% on period-end debt in ${where}.`,
        fix: "Check that interest is for this period only (not year to date) and that debt is the period-end balance.",
      })
    }
  }

  // Against other periods of the same length.
  const same = all
    .filter((q) => q.id !== p.id && q.periodMonths === p.periodMonths && q.isProjection === p.isProjection)
    .sort((a, b) => monthIndex(a.periodEnd) - monthIndex(b.periodEnd))
  const prior = [...same].reverse().find((q) => monthIndex(q.periodEnd) === monthIndex(p.periodEnd) - p.periodMonths)
  if (prior) {
    for (const f of ["revenue", "ebitda"] as const) {
      const a = prior.values[f]
      const b = v[f]
      if (has(a) && has(b) && Math.abs(a) > 0 && Math.abs(b) / Math.abs(a) > 3) {
        out.push({
          code: "implausible_jump",
          severity: "warning",
          field: f,
          message: `${fieldLabel(f)} is more than three times the prior period (${readableDate(prior.periodEnd)}).`,
          fix: "Check for year-to-date figures entered as a single period, or a units mix-up (thousands versus full figures).",
        })
      }
    }
  }

  // Year-to-date figures entered as period figures: each quarter is roughly the
  // first quarter times its position (100, 200, 300, 400). Summed into twelve
  // months they overstate EBITDA and can turn a breach into a pass.
  if (p.periodMonths === 3) {
    const chain: FinancialPeriod[] = [p]
    for (let k = 1; k <= 3; k++) {
      const q = same.find((x) => monthIndex(x.periodEnd) === monthIndex(p.periodEnd) - 3 * k)
      if (!q) break
      chain.unshift(q)
    }
    if (chain.length >= 3) {
      for (const f of ["revenue", "ebitda"] as const) {
        const vals = chain.map((c) => c.values[f])
        if (!vals.every((x) => has(x) && (x as number) > 0)) continue
        const first = vals[0] as number
        const cumulative = vals.every((x, i) => Math.abs((x as number) / first - (i + 1)) <= 0.12 * (i + 1))
        if (cumulative && !out.some((o) => o.code === "year_to_date")) {
          out.push({
            code: "year_to_date",
            severity: "warning",
            field: f,
            message: `${fieldLabel(f)} grows in step with the quarter count up to ${readableDate(p.periodEnd)} (about ${vals.map((x) => Math.round((x as number) / first)).join(", ")} times the first quarter). The figures look year to date.`,
            fix: "Enter each quarter on its own (this quarter's year-to-date figure less the last one), or enter one 12-month period.",
          })
        }
      }
    }
  }

  const overlaps = all.filter(
    (q) =>
      q.id !== p.id &&
      q.isProjection === p.isProjection &&
      q.periodMonths !== p.periodMonths &&
      monthIndex(q.periodEnd) > monthIndex(p.periodEnd) - p.periodMonths &&
      monthIndex(q.periodEnd) - q.periodMonths < monthIndex(p.periodEnd),
  )
  if (overlaps.length > 0) {
    out.push({
      code: "overlapping_periods",
      severity: "info",
      message: `This period overlaps ${overlaps.length} period${overlaps.length === 1 ? "" : "s"} of a different length.`,
      fix: "That's fine if they are consistent. Twelve-month totals never count the same month twice.",
    })
  }

  return out
}

/** Re-checks every period for a borrower. */
export function checkAll(periods: FinancialPeriod[], required: FinancialField[]): Map<string, DataIssue[]> {
  const map = new Map<string, DataIssue[]>()
  for (const p of periods) map.set(p.id, checkPeriod(p, periods, required))
  return map
}

/** Gaps between consecutive actual periods of the same length. */
export function findGaps(periods: FinancialPeriod[]): string[] {
  const out: string[] = []
  for (const len of [1, 3, 6, 12] as const) {
    const seq = periods.filter((p) => p.periodMonths === len && !p.isProjection).sort((a, b) => monthIndex(a.periodEnd) - monthIndex(b.periodEnd))
    for (let i = 1; i < seq.length; i++) {
      const gap = monthIndex(seq[i].periodEnd) - monthIndex(seq[i - 1].periodEnd)
      if (gap > len) {
        const missing = gap / len - 1
        const name = len === 3 ? "quarter" : len === 1 ? "month" : len === 6 ? "half year" : "year"
        const first = readableDate(monthEndFromIndex(monthIndex(seq[i - 1].periodEnd) + len))
        out.push(
          Number.isInteger(missing) && missing === 1
            ? `The ${name} ending ${first} is missing (between ${readableDate(seq[i - 1].periodEnd)} and ${readableDate(seq[i].periodEnd)}).`
            : `No ${len}-month period between ${readableDate(seq[i - 1].periodEnd)} and ${readableDate(seq[i].periodEnd)}; the first missing one ends ${first}.`,
        )
      }
    }
  }
  return out
}

export const countBlocking = (issues: DataIssue[]) => issues.filter((i) => i.severity === "warning").length
