import { describe, expect, it } from "vitest"
import { applyPreset, baseline, project, readDrivers, validateDrivers } from "./forecast"
import { runCovenant } from "./engine"
import type { Covenant, FinancialPeriod } from "./types"

let n = 0
const q = (periodEnd: string, revenue: number, extra: FinancialPeriod["values"] = {}, isProjection = false): FinancialPeriod => ({
  id: `p${++n}`, borrowerId: "b", periodEnd, periodMonths: 3, isProjection, source: "manual", issues: [], reviewedAt: null,
  values: { revenue, ebitda: revenue * 0.2, capex: revenue * 0.05, taxes_paid: revenue * 0.02, interest_expense: 50, scheduled_principal: 100, lease_payments: 0, cash: 500, total_debt: 4000, current_assets: 1500, current_liabilities: 1000, total_equity: 3000, ...extra },
})
const twoYears = [
  q("2025-03-31", 1000), q("2025-06-30", 1000), q("2025-09-30", 1000), q("2025-12-31", 1000),
  q("2026-03-31", 1100), q("2026-06-30", 1100), q("2026-09-30", 1100), q("2026-12-31", 1100),
]

describe("forecast baseline", () => {
  it("takes the latest twelve months and the year-on-year trend", () => {
    const b = baseline(twoYears)
    if ("error" in b) throw new Error(b.error)
    expect(b.lastActual).toBe("2026-12-31")
    expect(b.ltm.revenue).toBe(4400)
    expect(b.drivers.ebitdaMarginPct).toBe(20)
    expect(b.drivers.revenueGrowthPct).toBeCloseTo((Math.pow(1.1, 0.25) - 1) * 100, 1)
    expect(b.drivers.interestRatePct).toBe(5)
    expect(b.drivers.principalPerQuarter).toBe(100)
  })
  it("ignores existing projections and explains a gap", () => {
    expect("error" in baseline([q("2026-12-31", 1)])).toBe(true)
    const withProj = [...twoYears, q("2027-03-31", 9999, {}, true)]
    const b = baseline(withProj)
    expect("error" in b ? null : b.lastActual).toBe("2026-12-31")
  })
  it("starts growth at zero with only one year", () => {
    const b = baseline(twoYears.slice(4))
    expect("error" in b ? null : b.drivers.revenueGrowthPct).toBe(0)
  })
})

describe("projection", () => {
  const b = baseline(twoYears)
  if ("error" in b) throw new Error(b.error)
  it("rolls cash and debt forward quarter by quarter", () => {
    const d = { ...b.drivers, revenueGrowthPct: 0, quarters: 2 }
    const p = project(b, d, "b")
    expect(p.map((x) => x.periodEnd)).toEqual(["2027-03-31", "2027-06-30"])
    // Quarter 1: revenue 1100, EBITDA 220, capex 55, tax 22, interest 4000*5%/4=50, principal 100 -> flow -7.
    expect(p[0].values.total_debt).toBe(3900)
    expect(p[0].values.cash).toBe(493)
    expect(p.every((x) => x.isProjection)).toBe(true)
  })
  it("a downside scenario lowers margin and growth", () => {
    const d = applyPreset(b.drivers, "downside")
    expect(d.ebitdaMarginPct).toBe(17)
    expect(d.revenueGrowthPct).toBeCloseTo(b.drivers.revenueGrowthPct - 3, 5)
  })
  it("feeds the covenant engine and shows the projected breach", () => {
    const cov: Covenant = {
      id: "c", facilityId: "f", metric: "net_leverage", operator: "max", label: null, threshold: 4.5, stepDowns: [],
      frequency: "quarterly", firstTestDate: "2025-12-31", watchBufferPct: null, equityCureAllowed: false, maxCures: 0,
      definition: null, clauseReference: null, active: true,
    }
    const opts = { today: "2027-01-10", defaultWatchBufferPct: 15, horizonMonths: 24 }
    const base = runCovenant(cov, [...twoYears, ...project(b, { ...b.drivers, quarters: 6 }, "b")], [], opts)
    const severe = runCovenant(cov, [...twoYears, ...project(b, { ...applyPreset(b.drivers, "severe"), quarters: 6 }, "b")], [], opts)
    const fwd = (r: typeof base) => r.filter((x) => x.testDate > "2026-12-31" && x.value !== null)
    expect(fwd(base).length).toBe(6)
    expect(fwd(base).every((x) => x.projected)).toBe(true)
    expect(fwd(severe).some((x) => x.status === "breach")).toBe(true)
    expect(fwd(base).some((x) => x.status === "breach")).toBe(false)
  })
  it("validates and reads drivers", () => {
    expect(validateDrivers({ ...b.drivers, ebitdaMarginPct: 150 })).toHaveLength(1)
    expect(readDrivers({ quarters: "40", ebitdaMarginPct: "12.5", junk: 1 }, b.drivers)).toMatchObject({ quarters: 12, ebitdaMarginPct: 12.5 })
  })
})
