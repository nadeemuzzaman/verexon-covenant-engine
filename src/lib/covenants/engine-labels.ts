// Labels for the covenant engine's schedule, statuses and cure treatments.
// Safe in the browser; the engine itself (engine.ts) runs on the server only.

import type { CureTreatment, Frequency, TestStatus } from "./types"

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  semi_annual: "Half-yearly",
  annual: "Annually",
}

export const CURE_TREATMENT_LABEL: Record<CureTreatment, string> = {
  ebitda: "as deemed EBITDA",
  net_debt: "to reduce net debt",
  debt: "to repay debt",
  cash: "as cash",
  equity: "as equity",
  current_assets: "as cash injected into current assets",
}

export const STATUS_LABEL: Record<TestStatus, string> = {
  pass: "Compliant",
  watch: "Watch",
  breach: "Breach",
  waived: "Waived",
  cured: "Cured",
  not_available: "Data needed",
  upcoming: "Upcoming",
}

/** Severity for sorting: worst first. */
export const STATUS_RANK: Record<TestStatus, number> = {
  breach: 0,
  not_available: 1,
  watch: 2,
  waived: 3,
  cured: 4,
  upcoming: 5,
  pass: 6,
}
