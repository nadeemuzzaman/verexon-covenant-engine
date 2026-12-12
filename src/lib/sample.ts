// Sample portfolio, so a new workspace sees the finished product before it
// enters anything. Every sample row is marked is_sample / source 'sample', is
// badged "Sample data" in the app, and is removed in one click.

import type { FinancialField, MetricKey } from "@/lib/covenants/types"

type SampleCovenant = {
  metric: MetricKey
  operator: "max" | "min"
  threshold: number
  stepDowns?: { effective_from: string; threshold: number }[]
  equityCure?: boolean
  clause: string
}
type SampleBorrower = {
  name: string
  sector: string
  facility: { name: string; lender: string; type: string; commitment: number; outstanding: number; signed: string; maturity: string }
  covenants: SampleCovenant[]
  /** Quarterly figures, oldest first, ending at the last actual quarter. */
  quarters: Partial<Record<FinancialField, number>>[]
  projections: Partial<Record<FinancialField, number>>[]
  /** Quarter index whose figures carry an issue left for review. */
  unreviewed?: number
}

const QUARTER_ENDS = ["2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"]
const PROJ_ENDS = ["2026-12-31", "2027-03-31", "2027-06-30", "2027-09-30"]

function series(base: Partial<Record<FinancialField, number>>, growth: Partial<Record<FinancialField, number>>, n: number) {
  return Array.from({ length: n }, (_, i) => {
    const out: Partial<Record<FinancialField, number>> = {}
    for (const [k, v] of Object.entries(base) as [FinancialField, number][]) {
      const g = growth[k] ?? 0
      out[k] = Math.round(v * (1 + g) ** i)
    }
    return out
  })
}

const northwind: SampleBorrower = {
  name: "Northwind Logistics (sample)",
  sector: "Logistics",
  facility: { name: "Senior term loan B", lender: "Atlas Credit Partners (sample)", type: "term_loan", commitment: 25_000_000, outstanding: 21_500_000, signed: "2024-11-15", maturity: "2029-11-15" },
  covenants: [
    { metric: "net_leverage", operator: "max", threshold: 3.5, stepDowns: [{ effective_from: "2026-12-31", threshold: 3.25 }, { effective_from: "2027-12-31", threshold: 3 }], equityCure: true, clause: "Clause 22.2(a)" },
    { metric: "interest_cover", operator: "min", threshold: 3, clause: "Clause 22.2(b)" },
    { metric: "dscr", operator: "min", threshold: 1.2, clause: "Clause 22.2(c)" },
    { metric: "min_liquidity", operator: "min", threshold: 2_000_000, clause: "Clause 22.2(d)" },
  ],
  quarters: series(
    { revenue: 11_800_000, ebitda: 1_550_000, ebitda_addbacks: 90_000, interest_expense: 430_000, scheduled_principal: 500_000, lease_payments: 210_000, taxes_paid: 140_000, capex: 380_000, cash: 3_100_000, total_debt: 21_500_000, current_assets: 9_200_000, current_liabilities: 6_300_000, total_equity: 17_800_000, intangible_assets: 6_200_000 },
    { revenue: 0.02, ebitda: 0.025, cash: 0.01, total_equity: 0.012, current_assets: 0.015, current_liabilities: 0.01 },
    7,
  ),
  projections: [
    { revenue: 12_900_000, ebitda: 1_420_000, ebitda_addbacks: 60_000, interest_expense: 440_000, scheduled_principal: 500_000, lease_payments: 210_000, taxes_paid: 120_000, capex: 520_000, cash: 2_600_000, total_debt: 21_000_000, current_assets: 9_600_000, current_liabilities: 6_900_000, total_equity: 18_900_000, intangible_assets: 6_100_000 },
    { revenue: 12_400_000, ebitda: 1_180_000, ebitda_addbacks: 40_000, interest_expense: 440_000, scheduled_principal: 500_000, lease_payments: 210_000, taxes_paid: 90_000, capex: 480_000, cash: 2_250_000, total_debt: 20_500_000, current_assets: 9_300_000, current_liabilities: 7_000_000, total_equity: 18_700_000, intangible_assets: 6_000_000 },
    { revenue: 12_200_000, ebitda: 1_050_000, ebitda_addbacks: 40_000, interest_expense: 430_000, scheduled_principal: 500_000, lease_payments: 210_000, taxes_paid: 80_000, capex: 420_000, cash: 1_900_000, total_debt: 20_000_000, current_assets: 9_000_000, current_liabilities: 7_100_000, total_equity: 18_500_000, intangible_assets: 5_900_000 },
    { revenue: 12_600_000, ebitda: 1_300_000, ebitda_addbacks: 40_000, interest_expense: 420_000, scheduled_principal: 500_000, lease_payments: 210_000, taxes_paid: 100_000, capex: 400_000, cash: 2_100_000, total_debt: 19_500_000, current_assets: 9_300_000, current_liabilities: 7_000_000, total_equity: 18_700_000, intangible_assets: 5_800_000 },
  ],
  unreviewed: 6,
}

const meridian: SampleBorrower = {
  name: "Meridian Health Software (sample)",
  sector: "Software",
  facility: { name: "Growth term loan", lender: "Harbor Venture Debt (sample)", type: "venture_debt", commitment: 15_000_000, outstanding: 12_000_000, signed: "2025-02-01", maturity: "2028-02-01" },
  covenants: [
    { metric: "min_liquidity", operator: "min", threshold: 6_000_000, clause: "Section 7.1" },
    { metric: "min_revenue", operator: "min", threshold: 24_000_000, stepDowns: [{ effective_from: "2026-12-31", threshold: 28_000_000 }], clause: "Section 7.2" },
  ],
  quarters: series(
    { revenue: 6_100_000, ebitda: -1_400_000, interest_expense: 330_000, scheduled_principal: 0, taxes_paid: 0, capex: 120_000, cash: 19_500_000, total_debt: 12_000_000, current_assets: 24_000_000, current_liabilities: 7_200_000, total_equity: 21_000_000, intangible_assets: 2_000_000 },
    { revenue: 0.06, ebitda: -0.04, cash: -0.09, total_equity: -0.05, current_assets: -0.06 },
    7,
  ),
  projections: [
    { revenue: 8_800_000, ebitda: -1_050_000, interest_expense: 330_000, scheduled_principal: 0, taxes_paid: 0, capex: 150_000, cash: 9_600_000, total_debt: 12_000_000, current_assets: 15_000_000, current_liabilities: 7_400_000, total_equity: 14_800_000, intangible_assets: 2_000_000 },
    { revenue: 9_200_000, ebitda: -800_000, interest_expense: 330_000, scheduled_principal: 1_000_000, taxes_paid: 0, capex: 150_000, cash: 7_400_000, total_debt: 11_000_000, current_assets: 13_100_000, current_liabilities: 7_500_000, total_equity: 14_000_000, intangible_assets: 2_000_000 },
    { revenue: 9_700_000, ebitda: -500_000, interest_expense: 310_000, scheduled_principal: 1_000_000, taxes_paid: 0, capex: 150_000, cash: 5_700_000, total_debt: 10_000_000, current_assets: 11_600_000, current_liabilities: 7_600_000, total_equity: 13_500_000, intangible_assets: 2_000_000 },
    { revenue: 10_200_000, ebitda: -200_000, interest_expense: 290_000, scheduled_principal: 1_000_000, taxes_paid: 0, capex: 150_000, cash: 4_300_000, total_debt: 9_000_000, current_assets: 10_300_000, current_liabilities: 7_700_000, total_equity: 13_300_000, intangible_assets: 2_000_000 },
  ],
}

const harbor: SampleBorrower = {
  name: "Harborline Foods (sample)",
  sector: "Food manufacturing",
  facility: { name: "Revolving credit facility", lender: "Atlas Credit Partners (sample)", type: "revolver", commitment: 10_000_000, outstanding: 6_500_000, signed: "2024-06-30", maturity: "2027-06-30" },
  covenants: [
    { metric: "total_leverage", operator: "max", threshold: 3, clause: "Clause 21.1" },
    { metric: "current_ratio", operator: "min", threshold: 1.2, clause: "Clause 21.2" },
    { metric: "min_tangible_net_worth", operator: "min", threshold: 9_000_000, clause: "Clause 21.3" },
  ],
  quarters: series(
    { revenue: 8_400_000, ebitda: 760_000, interest_expense: 160_000, scheduled_principal: 0, taxes_paid: 70_000, capex: 210_000, cash: 1_100_000, total_debt: 8_600_000, current_assets: 7_900_000, current_liabilities: 6_200_000, total_equity: 12_400_000, intangible_assets: 2_900_000 },
    { ebitda: -0.03, current_assets: -0.015, current_liabilities: 0.01, total_equity: -0.01 },
    7,
  ),
  projections: [],
}

export const SAMPLE_BORROWERS = { borrower: [northwind], lender: [northwind, meridian, harbor] }

export const SAMPLE_QUARTER_ENDS = QUARTER_ENDS
export const SAMPLE_PROJECTION_ENDS = PROJ_ENDS
export type { SampleBorrower }
