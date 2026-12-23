// Labels for payment-in-kind compounding. Safe in the browser; the accrual
// calculation (pik.ts) runs on the server only.

export type PikCompounding = "monthly" | "quarterly" | "semi_annual" | "annual"

export const PIK_COMPOUNDING_LABEL: Record<PikCompounding, string> = {
  monthly: "monthly",
  quarterly: "quarterly",
  semi_annual: "every six months",
  annual: "yearly",
}
