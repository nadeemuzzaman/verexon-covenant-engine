// Shared types for the covenant engine. Pure data: safe on server and client.

export type MetricKey =
  | "net_leverage"
  | "total_leverage"
  | "interest_cover"
  | "dscr"
  | "fccr"
  | "current_ratio"
  | "min_liquidity"
  | "min_net_worth"
  | "min_tangible_net_worth"
  | "max_capex"
  | "gearing"
  | "min_revenue"
  | "min_ebitda"

export type Operator = "max" | "min"
export type Frequency = "monthly" | "quarterly" | "semi_annual" | "annual"

/** Fields of one financial period. Flows are the period's own activity; balances are at period end. */
export const FLOW_FIELDS = [
  "revenue",
  "ebitda",
  "ebitda_addbacks",
  "interest_expense",
  "scheduled_principal",
  "lease_payments",
  "taxes_paid",
  "capex",
] as const
export const BALANCE_FIELDS = [
  "cash",
  "total_debt",
  "current_assets",
  "current_liabilities",
  "total_equity",
  "intangible_assets",
] as const
export type FlowField = (typeof FLOW_FIELDS)[number]
export type BalanceField = (typeof BALANCE_FIELDS)[number]
export type FinancialField = FlowField | BalanceField
export const FINANCIAL_FIELDS: readonly FinancialField[] = [...FLOW_FIELDS, ...BALANCE_FIELDS]

export type FinancialPeriod = {
  id: string
  borrowerId: string
  /** ISO date, the last day of the period. */
  periodEnd: string
  periodMonths: 1 | 3 | 6 | 12
  isProjection: boolean
  values: Partial<Record<FinancialField, number | null>>
  source: "manual" | "upload" | "cfo_suite" | "sample" | "forecast"
  issues: DataIssue[]
  reviewedAt: string | null
  /** Itemised EBITDA adjustments recorded against this period (F12). */
  adjustments?: Adjustment[]
}

/** Kinds of EBITDA adjustment that facility agreements treat differently. */
export const ADJUSTMENT_CATEGORIES = [
  "restructuring",
  "transaction_costs",
  "one_off_items",
  "non_cash_items",
  "run_rate_synergies",
  "pro_forma_acquisitions",
  "other",
] as const
export type AdjustmentCategory = (typeof ADJUSTMENT_CATEGORIES)[number]

export type Adjustment = {
  id: string
  periodId: string
  category: AdjustmentCategory
  /** Positive adds to EBITDA, negative deducts (for example a one-off gain). */
  amount: number
  description: string
  evidence: string | null
}

export type CategoryRule = { allowed: boolean; capPct: number | null; capAmount: number | null }

/** An agreement's own EBITDA definition: which adjustments count and how far (F12). */
export type EbitdaDefinition = {
  id: string
  facilityId: string
  name: string
  clauseReference: string | null
  text: string | null
  /** Overall cap on positive adjustments, as a percent. */
  capPct: number | null
  /** reported: percent of EBITDA before adjustments; adjusted: percent of EBITDA after them. */
  capBasis: "reported" | "adjusted"
  /** Overall cap on positive adjustments over the twelve months, in dollars. */
  capAmount: number | null
  categoryRules: Partial<Record<AdjustmentCategory, CategoryRule>>
  /** Most cash that may be netted against debt in net leverage. */
  cashNettingCap: number | null
}

export type StepDown = { effectiveFrom: string; threshold: number }

export type Covenant = {
  id: string
  facilityId: string
  metric: MetricKey
  operator: Operator
  label: string | null
  threshold: number
  stepDowns: StepDown[]
  frequency: Frequency
  firstTestDate: string
  watchBufferPct: number | null
  equityCureAllowed: boolean
  maxCures: number
  /**
   * How the agreement applies an equity cure to a leverage covenant (COV-02):
   * "ebitda" deems the cure EBITDA of the tested quarter, which then stays in
   * every later LTM test that includes that quarter; "debt" applies the cash to
   * reduce (net) debt for that test only. Ignored for other covenants.
   * Missing means "ebitda", the treatment before this setting existed.
   */
  cureType?: CureType
  definition: string | null
  clauseReference: string | null
  active: boolean
  /** The agreement's EBITDA definition this covenant uses, if one is recorded. */
  definitionId?: string | null
  /** Resolved by the data layer from definitionId. */
  ebitdaDefinition?: EbitdaDefinition | null
}

export type CureType = "ebitda" | "debt"

export type CureKind = "equity_cure" | "waiver" | "threshold_reset"
export type Cure = {
  id: string
  covenantId: string
  testDate: string
  kind: CureKind
  amount: number | null
  resetThreshold: number | null
  reference: string | null
  note: string | null
}

export type IssueSeverity = "error" | "warning" | "info"
export type DataIssue = {
  code: string
  severity: IssueSeverity
  field?: FinancialField
  message: string
  /** Where to fix it, in plain words. */
  fix?: string
}

/** What an applied equity cure was added to or taken from. */
export type CureTreatment = "ebitda" | "net_debt" | "debt" | "cash" | "equity" | "current_assets"

/** A cure on an earlier test date that still counts as deemed EBITDA. */
export type CarriedCure = { testDate: string; amount: number; reference: string | null; periodIds: string[] }

export type TestStatus =
  | "pass"
  | "watch"
  | "breach"
  | "waived"
  | "cured"
  | "not_available"
  | "upcoming"

export type Component = { label: string; value: number | null; field?: FinancialField; basis?: "ltm" | "point" }

export type TestResult = {
  covenantId: string
  testDate: string
  status: TestStatus
  /** True when any input period is a projection. */
  projected: boolean
  value: number | null
  threshold: number
  operator: Operator
  /** Headroom as a share of the threshold: positive is inside the covenant. */
  headroomPct: number | null
  /** How far the driving input can move before a breach (e.g. EBITDA decline), in dollars. */
  cushion: { label: string; amount: number; pctOfBase: number | null } | null
  components: Component[]
  /** Why the value couldn't be calculated, or other notes the reader needs. */
  notes: string[]
  /** Input periods used (ids), for traceability. */
  periodIds: string[]
  cureApplied: { kind: CureKind; amount: number | null; reference: string | null; treatment?: CureTreatment } | null
  /**
   * Equity cures on earlier test dates whose deemed EBITDA is still inside this
   * test's twelve months (COV-01), oldest first. Empty when none.
   */
  carriedCures?: CarriedCure[]
  /** Set by the data layer: reasons the result rests on inputs with unreviewed warnings. */
  provisional?: string[]
}
