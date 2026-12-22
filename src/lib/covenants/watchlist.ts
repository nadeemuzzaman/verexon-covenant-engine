/**
 * Lender watchlist and internal risk rating (feature I11). The rating is the
 * lender's own grade; the engine never sets it. What the engine does is
 * suggest a borrower for the watchlist when its covenants show stress, so a
 * credit officer decides with the evidence in front of them.
 */
import type { TestStatus } from "./types"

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

export type WatchInput = {
  borrowerId: string
  name: string
  onWatchlist: boolean
  riskRating: number | null
  /** Current status of each active covenant. */
  current: TestStatus[]
  /** True when any projection shows a breach within the forecast horizon. */
  projectedBreach: boolean
}

export type WatchRow = WatchInput & { reasons: string[]; suggested: boolean }

/** Evidence for a watchlist entry, in plain words, worst first. */
export function watchReasons(b: Pick<WatchInput, "current" | "projectedBreach" | "riskRating">): string[] {
  const out: string[] = []
  const breaches = b.current.filter((s) => s === "breach").length
  const watch = b.current.filter((s) => s === "watch").length
  const missing = b.current.filter((s) => s === "not_available").length
  if (breaches) out.push(`${breaches} covenant${breaches === 1 ? "" : "s"} in breach`)
  if (b.projectedBreach) out.push("projected breach")
  if (watch) out.push(`${watch} inside the watch buffer`)
  if (missing) out.push(`${missing} without figures`)
  if ((b.riskRating ?? 0) >= 4) out.push(`rated ${ratingLabel(b.riskRating).toLowerCase()}`)
  return out
}

/** Borrowers on the watchlist, then those the evidence suggests adding; each with its reasons. */
export function buildWatchlist(rows: WatchInput[]): WatchRow[] {
  const out: WatchRow[] = []
  for (const r of rows) {
    const reasons = watchReasons(r)
    const stressed = r.current.includes("breach") || r.projectedBreach || (r.riskRating ?? 0) >= 4
    if (r.onWatchlist || stressed) out.push({ ...r, reasons, suggested: !r.onWatchlist })
  }
  // Watched first; then breaches, projected breaches, and the worse grade.
  const score = (w: WatchRow) => (w.onWatchlist ? 0 : 100) - (w.current.includes("breach") ? 50 : 0) - (w.projectedBreach ? 20 : 0) - (w.riskRating ?? 0) * 5
  return out.sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name))
}
