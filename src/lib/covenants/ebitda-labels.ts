// Labels, hints and form defaults for EBITDA adjustments. Safe in the
// browser; the bridge and its rules (ebitda.ts) run on the server only.

import type { AdjustmentCategory } from "./types"

export const ADJUSTMENT_LABEL: Record<AdjustmentCategory, string> = {
  restructuring: "Restructuring and reorganisation costs",
  transaction_costs: "Transaction costs",
  one_off_items: "One-off and exceptional items",
  non_cash_items: "Non-cash items",
  run_rate_synergies: "Run-rate cost savings and synergies",
  pro_forma_acquisitions: "Pro forma EBITDA of acquisitions",
  definitional: "Items the definition itself sets (not add-backs)",
  other: "Other adjustments",
}

export const ADJUSTMENT_HINT: Record<AdjustmentCategory, string> = {
  restructuring: "Severance, site closures, reorganisation fees.",
  transaction_costs: "Fees for financings, acquisitions or disposals.",
  one_off_items: "Litigation settlements, exceptional losses or gains.",
  non_cash_items: "Share-based pay, impairments, unrealised losses.",
  run_rate_synergies: "Savings expected but not yet in the figures, as claimed for the twelve months to this period end, net of savings already realised. Agreements usually cap these hardest.",
  pro_forma_acquisitions: "Earnings of a business acquired during the twelve months to this period end, for the months before completion.",
  definitional: "The definition's own exclusions and inclusions: minority interests' share deducted, joint-venture or associate profits replaced by dividends received, capitalised development costs deducted, pension items. Never capped; caps measured on EBITDA before add-backs start after these.",
  other: "Anything the agreement permits that fits no other heading.",
}

/**
 * Categories that agreements state as one figure for the twelve months ending
 * on a test date, not as a flow of each period (COV-28). New adjustments of
 * these kinds default to "as at the test date".
 */
export const TEST_DATE_CATEGORIES: ReadonlySet<AdjustmentCategory> = new Set(["run_rate_synergies", "pro_forma_acquisitions"])

/**
 * Overall-cap scope a new definition starts with (COV-09): most agreements put
 * cost savings, synergies, restructuring and one-off items under the aggregate
 * cap and leave acquired EBITDA and non-cash items outside it.
 */
export const OUTSIDE_OVERALL_CAP_BY_DEFAULT: ReadonlySet<AdjustmentCategory> = new Set(["pro_forma_acquisitions", "non_cash_items"])
