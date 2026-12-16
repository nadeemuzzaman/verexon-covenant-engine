import { describe, expect, it } from "vitest"
import { runCovenant, runTest, testDates, thresholdAt, nextTestDate } from "./engine"
import { ltm, monthEndFromIndex, monthIndex, selectLtmPeriods, toMonthEnd } from "./periods"
import type { Covenant, Cure, FinancialPeriod } from "./types"

let n = 0
function q(periodEnd: string, values: FinancialPeriod["values"], months: 1 | 3 | 6 | 12 = 3, isProjection = false): FinancialPeriod {
  return { id: `p${++n}`, borrowerId: "b", periodEnd, periodMonths: months, isProjection, values, source: "manual", issues: [], reviewedAt: null }
}
function cov(partial: Partial<Covenant>): Covenant {
  return {
    id: "c1", facilityId: "f", metric: "net_leverage", operator: "max", label: null, threshold: 3.5, stepDowns: [],
    frequency: "quarterly", firstTestDate: "2026-03-31", watchBufferPct: null, equityCureAllowed: false, maxCures: 0,
    definition: null, clauseReference: null, active: true, ...partial,
  }
}
const opts = { today: "2026-12-12", defaultWatchBufferPct: 15 }

// Four quarters of 2026; EBITDA 250 each = 1,000 LTM at 2026-12-31.
const year = [
  q("2026-03-31", { ebitda: 250, interest_expense: 50, cash: 400, total_debt: 3000 }),
  q("2026-06-30", { ebitda: 250, interest_expense: 50, cash: 400, total_debt: 3000 }),
  q("2026-09-30", { ebitda: 250, interest_expense: 50, cash: 400, total_debt: 3000 }),
  q("2026-12-31", { ebitda: 250, interest_expense: 50, cash: 500, total_debt: 3200 }),
]

describe("periods", () => {
  it("normalises to month end, including leap years", () => {
    expect(toMonthEnd("2028-02-03")).toBe("2028-02-29")
    expect(monthEndFromIndex(monthIndex("2026-11-15"))).toBe("2026-11-30")
  })
  it("builds LTM from four quarters", () => {
    expect(ltm(year, "2026-12-31", "ebitda").value).toBe(1000)
  })
  it("never treats a missing quarter as zero", () => {
    const r = ltm(year.slice(1), "2026-12-31", "ebitda")
    expect(r.value).toBeNull()
    expect(r.missing).toContain("31 Mar 2026")
  })
  it("mixes an annual and quarters without double counting", () => {
    const fy = q("2025-12-31", { ebitda: 900 }, 12)
    const quarters = [q("2026-03-31", { ebitda: 300 })]
    // Twelve months to 2026-03-31 need Apr-Dec 2025 too; an annual period can't be split.
    expect(ltm([fy, ...quarters], "2026-03-31", "ebitda").value).toBeNull()
    expect(ltm([fy], "2025-12-31", "ebitda").value).toBe(900)
    const months = Array.from({ length: 9 }, (_, i) => q(monthEndFromIndex(monthIndex("2025-04-30") + i), { ebitda: 70 }, 1))
    const sel = selectLtmPeriods([fy, ...quarters, ...months], "2026-03-31")
    expect(sel.gapAt).toBeNull()
    expect(ltm([fy, ...quarters, ...months], "2026-03-31", "ebitda").value).toBe(300 + 9 * 70)
  })
  it("treats a blank value in a chosen period as missing", () => {
    const p = [...year.slice(0, 3), q("2026-12-31", { ebitda: null })]
    expect(ltm(p, "2026-12-31", "ebitda").value).toBeNull()
  })
})

describe("schedule and thresholds", () => {
  it("lists quarterly test dates", () => {
    expect(testDates(cov({}), "2026-12-31")).toEqual(["2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"])
    expect(nextTestDate(cov({}), "2026-12-12")).toBe("2026-12-31")
  })
  it("applies step-downs from their effective date", () => {
    const c = cov({ threshold: 4, stepDowns: [{ effectiveFrom: "2026-09-30", threshold: 3.5 }, { effectiveFrom: "2027-06-30", threshold: 3 }] })
    expect(thresholdAt(c, "2026-06-30")).toBe(4)
    expect(thresholdAt(c, "2026-09-30")).toBe(3.5)
    expect(thresholdAt(c, "2027-12-31")).toBe(3)
  })
})

describe("tests", () => {
  it("passes net leverage with headroom and cushion", () => {
    const r = runTest(cov({}), "2026-12-31", year, [], { ...opts, today: "2027-01-31" })
    // (3200 - 500) / 1000 = 2.7x
    expect(r.value).toBeCloseTo(2.7)
    expect(r.status).toBe("pass")
    expect(r.headroomPct).toBeCloseTo((3.5 - 2.7) / 3.5)
    // EBITDA could fall to 2700 / 3.5 = 771.43
    expect(r.cushion?.amount).toBeCloseTo(1000 - 2700 / 3.5)
  })
  it("flags watch inside the buffer and breach above the threshold", () => {
    expect(runTest(cov({ threshold: 3 }), "2026-12-31", year, [], { ...opts, today: "2027-01-31" }).status).toBe("watch")
    expect(runTest(cov({ threshold: 2.5 }), "2026-12-31", year, [], { ...opts, today: "2027-01-31" }).status).toBe("breach")
  })
  it("breaches leverage when EBITDA is negative instead of showing a negative ratio", () => {
    const neg = year.map((p) => ({ ...p, values: { ...p.values, ebitda: -10 } }))
    const r = runTest(cov({}), "2026-12-31", neg, [], { ...opts, today: "2027-01-31" })
    expect(r.status).toBe("breach")
    expect(r.value).toBeNull()
  })
  it("applies an equity cure only when the covenant allows it", () => {
    const cure: Cure = { id: "x", covenantId: "c1", testDate: "2026-12-31", kind: "equity_cure", amount: 200, resetThreshold: null, reference: "Cure notice 1", note: null }
    const tight = cov({ threshold: 2.5 })
    expect(runTest(tight, "2026-12-31", year, [cure], { ...opts, today: "2027-01-31" }).status).toBe("breach")
    const allowed = cov({ threshold: 2.5, equityCureAllowed: true, maxCures: 2 })
    const r = runTest(allowed, "2026-12-31", year, [cure], { ...opts, today: "2027-01-31" })
    // 2700 / 1200 = 2.25x
    expect(r.status).toBe("cured")
    expect(r.value).toBeCloseTo(2.25)
  })
  it("marks a waived breach", () => {
    const w: Cure = { id: "w", covenantId: "c1", testDate: "2026-12-31", kind: "waiver", amount: null, resetThreshold: null, reference: "Waiver letter", note: null }
    expect(runTest(cov({ threshold: 2.5 }), "2026-12-31", year, [w], { ...opts, today: "2027-01-31" }).status).toBe("waived")
  })
  it("says data is needed for a past test without inputs, and upcoming for a future one", () => {
    const results = runCovenant(cov({ firstTestDate: "2025-12-31" }), year, [], { ...opts, horizonMonths: 3 })
    expect(results[0].status).toBe("not_available")
    expect(results.at(-1)?.status).toBe("upcoming")
  })
  it("computes interest cover and DSCR", () => {
    const ic = runTest(cov({ metric: "interest_cover", operator: "min", threshold: 3 }), "2026-12-31", year, [], { ...opts, today: "2027-01-31" })
    expect(ic.value).toBeCloseTo(5)
    const ds = year.map((p) => ({ ...p, values: { ...p.values, taxes_paid: 20, capex: 30, scheduled_principal: 100 } }))
    const d = runTest(cov({ metric: "dscr", operator: "min", threshold: 1.2 }), "2026-12-31", ds, [], { ...opts, today: "2027-01-31" })
    // (1000 - 80 - 120) / (200 + 400) = 1.333
    expect(d.value).toBeCloseTo(800 / 600)
    expect(d.status).toBe("watch")
  })
  it("adds permitted adjustments to EBITDA and warns when they are large", () => {
    const adj = year.map((p) => ({ ...p, values: { ...p.values, ebitda_addbacks: 100 } }))
    const r = runTest(cov({}), "2026-12-31", adj, [], { ...opts, today: "2027-01-31" })
    expect(r.value).toBeCloseTo(2700 / 1400)
    expect(r.notes.join(" ")).toContain("40%")
  })
  it("marks results from projections", () => {
    const proj = [...year, q("2027-03-31", { ebitda: 50, interest_expense: 50, cash: 100, total_debt: 3200 }, 3, true)]
    const r = runTest(cov({}), "2027-03-31", proj, [], opts)
    expect(r.projected).toBe(true)
    // (3200-100)/(750+50) = 3.875 -> breach
    expect(r.status).toBe("breach")
  })
  it("passes interest cover when there is no interest, without inventing a ratio", () => {
    const z = year.map((p) => ({ ...p, values: { ...p.values, interest_expense: 0 } }))
    const r = runTest(cov({ metric: "interest_cover", operator: "min", threshold: 3 }), "2026-12-31", z, [], { ...opts, today: "2027-01-31" })
    expect(r.status).toBe("pass")
    expect(r.value).toBeNull()
  })
})
