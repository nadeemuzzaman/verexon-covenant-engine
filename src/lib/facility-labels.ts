export type FacilityType = "term_loan" | "revolver" | "unitranche" | "venture_debt" | "bond" | "other"

export const FACILITY_TYPE_LABEL: Record<FacilityType, string> = {
  term_loan: "Term loan",
  revolver: "Revolving credit facility",
  unitranche: "Unitranche",
  venture_debt: "Venture debt",
  bond: "Bond or private placement",
  other: "Other",
}
