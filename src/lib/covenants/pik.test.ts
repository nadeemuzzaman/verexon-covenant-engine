import { describe, expect, it } from "vitest"
import { accreted, pikNext12m } from "./pik"
import { maturityWall } from "./maturity"

describe("PIK interest", () => {
  it("leaves the amount unchanged without PIK", () => {
    expect(accreted({ outstanding: 100, pikRatePct: null, pikCompounding: "quarterly" }, "2026-01-01", "2030-01-01")).toBe(100)
  })
  it("compounds quarterly", () => {
    const v = accreted({ outstanding: 1_000_000, pikRatePct: 8, pikCompounding: "quarterly" }, "2026-01-01", "2027-01-01")!
    expect(v).toBeCloseTo(1_000_000 * Math.pow(1.02, 4), -1)
  })
  it("gives twelve months of PIK", () => {
    expect(pikNext12m({ outstanding: 1_000_000, pikRatePct: 10, pikCompounding: "annual" }, "2026-12-23")).toBeCloseTo(100_000, -1)
    expect(pikNext12m({ outstanding: 1_000_000, pikRatePct: null, pikCompounding: "annual" }, "2026-12-23")).toBe(0)
  })
  it("puts the balance due at maturity on the maturity wall", () => {
    const w = maturityWall(
      [
        { outstanding: 1_000_000, maturityDate: "2028-12-23", status: "active", pikRatePct: 10, pikCompounding: "annual" },
        { outstanding: 500_000, maturityDate: "2028-06-30", status: "active" },
      ],
      "2026-12-23",
    )
    expect(w.buckets[0].outstanding).toBeCloseTo(1_210_000 + 500_000, -3)
    expect(w.pik).toBeCloseTo(210_000, -3)
    expect(w.total).toBeCloseTo(1_710_000, -3)
  })
})
