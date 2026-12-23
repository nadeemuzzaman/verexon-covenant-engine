// The lender's internal risk grades. Safe in the browser; the watchlist
// suggestions (watchlist.ts) run on the server only.

export const RISK_RATINGS = [
  { value: 1, label: "1 · Strong" },
  { value: 2, label: "2 · Satisfactory" },
  { value: 3, label: "3 · Watch" },
  { value: 4, label: "4 · Substandard" },
  { value: 5, label: "5 · Doubtful" },
] as const

export function ratingLabel(r: number | null | undefined): string {
  return RISK_RATINGS.find((x) => x.value === r)?.label ?? "Not rated"
}
