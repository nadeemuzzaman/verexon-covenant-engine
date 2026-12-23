// Covenant names, test direction, kind and default threshold: what a form or
// a report needs to label a covenant. Safe in the browser. The definitions,
// inputs and calculations stay in metrics.ts, which runs on the server only.

import type { MetricKey, Operator } from "./types"

export type MetricKind = "ratio" | "amount"

export type MetricLabel = {
  key: MetricKey
  name: string
  short: string
  operator: Operator
  kind: MetricKind
  defaultThreshold: number
}

export const METRIC_LABELS: Record<MetricKey, MetricLabel> = {
  net_leverage: { key: "net_leverage", name: "Net leverage", short: "Net debt / EBITDA", operator: "max", kind: "ratio", defaultThreshold: 3.5 },
  total_leverage: { key: "total_leverage", name: "Total leverage", short: "Debt / EBITDA", operator: "max", kind: "ratio", defaultThreshold: 4 },
  interest_cover: { key: "interest_cover", name: "Interest cover", short: "EBITDA / Interest", operator: "min", kind: "ratio", defaultThreshold: 3 },
  dscr: { key: "dscr", name: "Debt service cover", short: "DSCR", operator: "min", kind: "ratio", defaultThreshold: 1.2 },
  fccr: { key: "fccr", name: "Fixed charge cover", short: "FCCR", operator: "min", kind: "ratio", defaultThreshold: 1.1 },
  current_ratio: { key: "current_ratio", name: "Current ratio", short: "Current ratio", operator: "min", kind: "ratio", defaultThreshold: 1.2 },
  min_liquidity: { key: "min_liquidity", name: "Minimum liquidity", short: "Minimum cash", operator: "min", kind: "amount", defaultThreshold: 1_000_000 },
  min_net_worth: { key: "min_net_worth", name: "Minimum net worth", short: "Net worth", operator: "min", kind: "amount", defaultThreshold: 5_000_000 },
  min_tangible_net_worth: { key: "min_tangible_net_worth", name: "Minimum tangible net worth", short: "Tangible net worth", operator: "min", kind: "amount", defaultThreshold: 3_000_000 },
  max_capex: { key: "max_capex", name: "Maximum capital expenditure", short: "Capex cap", operator: "max", kind: "amount", defaultThreshold: 2_000_000 },
  gearing: { key: "gearing", name: "Gearing", short: "Debt / Equity", operator: "max", kind: "ratio", defaultThreshold: 2 },
  min_revenue: { key: "min_revenue", name: "Minimum revenue", short: "LTM revenue", operator: "min", kind: "amount", defaultThreshold: 10_000_000 },
  min_ebitda: { key: "min_ebitda", name: "Minimum EBITDA", short: "LTM EBITDA", operator: "min", kind: "amount", defaultThreshold: 2_000_000 },
}

export const METRIC_LABEL_LIST: MetricLabel[] = Object.values(METRIC_LABELS)

/** What the covenant form shows for each covenant: display text and two switches, nothing of the calculation. Built on the server (metricFormHints). */
export type MetricFormHint = { formula: string; purpose: string; typical: string; usesEbitda: boolean; curable: boolean; usuallyDiffers?: string }
