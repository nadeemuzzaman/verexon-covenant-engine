import { describe, expect, it } from "vitest"
import { runTest } from "./engine"
import { sourceTrail } from "./source-rows"
import type { Covenant, FinancialPeriod, MetricKey } from "./types"

let n = 0
function q(periodEnd: string, values: FinancialPeriod["values"], months: 1 | 3 | 6 | 12 = 3, isProjection = false): FinancialPeriod {
  return { id: `p${++n}`, borrowerId: "b", periodEnd, periodMonths: months, isProjection, values, source: "manual", issues: [], reviewedAt: null }
}
function cov(metric: MetricKey, threshold: number): Covenant {
  return {
    id: "c1", facilityId: "f", metric, operator: "max", label: null, threshold, stepDowns: [],
    frequency: "quarterly", firstTestDate: "2026-03-31", watchBufferPct: null, equityCureAllowed: false, maxCures: 0,
    definition: null, clauseReference: null, active: true,
  } as Covenant
}
const opts = { today: "2027-01-31", defaultWatchBufferPct: 15 }
const v = { ebitda: 250, interest_expense: 50, taxes_paid: 20, capex: 30, scheduled_principal: 40, cash: 400, total_debt: 3000 }
const periods = [
  q("2025-12-31", { ...v, ebitda: 999 }),
  q("2026-03-31", v),
  q("2026-06-30", { ...v, ebitda: 260 }),
  q("2026-09-30", v),
  q("2026-12-31", { ...v, ebitda: 240, cash: 500, total_debt: 3200 }),
]

describe("sourceTrail", () => {
  for (const metric of ["net_leverage", "interest_cover", "dscr"] as MetricKey[]) {
    it(`rows add up to every traceable figure of ${metric}`, () => {
      const r = runTest(cov(metric, 3.5), "2026-12-31", periods, [], opts)
      const traced = r.components.filter((c) => c.field)
      expect(traced.length).toBeGreaterThan(0)
      for (const c of traced) {
        const trail = sourceTrail(c, r, periods)
        expect(trail).not.toBeNull()
        expect(Math.abs(trail!.total as number)).toBeCloseTo(Math.abs(c.value as number))
      }
    })
  }
  it("uses the four quarters of the test year, oldest first, not the year before", () => {
    const r = runTest(cov("net_leverage", 3.5), "2026-12-31", periods, [], opts)
    const ebitda = r.components.find((c) => c.field === "ebitda")!
    const trail = sourceTrail(ebitda, r, periods)!
    expect(trail.rows.map((x) => x.periodEnd)).toEqual(["2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"])
    expect(trail.total).toBe(1000)
  })
  it("takes balances from the period ending on the test date", () => {
    const r = runTest(cov("net_leverage", 3.5), "2026-12-31", periods, [], opts)
    const debt = r.components.find((c) => c.field === "total_debt")!
    const trail = sourceTrail(debt, r, periods)!
    expect(trail.basis).toBe("point")
    expect(trail.rows).toHaveLength(1)
    expect(trail.total).toBe(3200)
  })
  it("returns nothing for a derived figure", () => {
    const r = runTest(cov("net_leverage", 3.5), "2026-12-31", periods, [], opts)
    expect(sourceTrail({ label: "Net debt", value: 2700 }, r, periods)).toBeNull()
  })
})
