// Labels for the financial fields a covenant test reads. Safe in the browser;
// the period and LTM logic (periods.ts) runs on the server only.

import type { BalanceField, FlowField } from "./types"

export const FIELD_LABELS: Record<FlowField | BalanceField, string> = {
  revenue: "Revenue",
  ebitda: "EBITDA (reported)",
  ebitda_addbacks: "EBITDA adjustments permitted by the facility",
  interest_expense: "Interest expense",
  scheduled_principal: "Scheduled principal repayments",
  lease_payments: "Lease and rent payments",
  taxes_paid: "Cash taxes paid",
  capex: "Capital expenditure",
  cash: "Cash and cash equivalents",
  total_debt: "Total financial debt",
  current_assets: "Current assets",
  current_liabilities: "Current liabilities",
  total_equity: "Total equity (net worth)",
  intangible_assets: "Intangible assets and goodwill",
}

export function fieldLabel(f: FlowField | BalanceField): string {
  return FIELD_LABELS[f]
}
