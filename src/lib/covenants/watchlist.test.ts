import { describe, expect, it } from "vitest"
import { buildWatchlist, ratingLabel, watchReasons } from "./watchlist"

describe("watchlist", () => {
  it("explains the evidence worst first", () => {
    expect(watchReasons({ current: ["pass", "breach", "watch", "not_available"], projectedBreach: true, riskRating: 4 })).toEqual([
      "1 covenant in breach",
      "projected breach",
      "1 inside the watch buffer",
      "1 without figures",
      "rated 4 · substandard",
    ])
  })
  it("lists watched borrowers first, then suggests stressed ones, and leaves healthy ones out", () => {
    const rows = buildWatchlist([
      { borrowerId: "a", name: "Alpha", onWatchlist: false, riskRating: 2, current: ["pass"], projectedBreach: false },
      { borrowerId: "b", name: "Beta", onWatchlist: false, riskRating: null, current: ["breach"], projectedBreach: false },
      { borrowerId: "c", name: "Gamma", onWatchlist: true, riskRating: 3, current: ["pass"], projectedBreach: false },
      { borrowerId: "d", name: "Delta", onWatchlist: false, riskRating: 1, current: ["pass"], projectedBreach: true },
    ])
    expect(rows.map((r) => [r.name, r.suggested])).toEqual([
      ["Gamma", false],
      ["Beta", true],
      ["Delta", true],
    ])
  })
  it("labels ratings and the unrated", () => {
    expect(ratingLabel(5)).toBe("5 · Doubtful")
    expect(ratingLabel(null)).toBe("Not rated")
  })
})
