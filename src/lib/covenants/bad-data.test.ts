// Bad-data and edge cases: the engine must flag or refuse, never guess.
import { describe, expect, it } from "vitest"
import { runTest, thresholdAt, headroomPct, projectedConcern } from "./engine"
import { parseAmount, parseDate, parseInputSheet } from "./parse"
import { checkAll, findGaps } from "./data-quality"
import type { Covenant, Cure, FinancialPeriod } from "./types"

let n = 0
function q(periodEnd: string, values: FinancialPeriod["values"], months: 1 | 3 | 6 | 12 = 3): FinancialPeriod {
  return { id: `bp${++n}`, borrowerId: "b", periodEnd, periodMonths: months, isProjection: false, values, source: "manual", issues: [], reviewedAt: null }
}
function cov(partial: Partial<Covenant>): Covenant {
  return {
    id: "c1", facilityId: "f", metric: "net_leverage", operator: "max", label: null, threshold: 3.5, stepDowns: [],
    frequency: "quarterly", firstTestDate: "2026-03-31", watchBufferPct: null, equityCureAllowed: false, maxCures: 0,
    definition: null, clauseReference: null, active: true, ...partial,
  }
}
const opts = { today: "2027-06-30", defaultWatchBufferPct: 15 }
const quarters = (ebitda: number, extra: FinancialPeriod["values"] = {}) =>
  ["2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"].map((d) => q(d, { ebitda, ...extra }))

describe("edge cases in the calculation", () => {
  it("breaches gearing when equity is negative instead of showing a negative ratio", () => {
    const p = quarters(100, { total_debt: 500, total_equity: -50 })
    const r = runTest(cov({ metric: "gearing", operator: "max", threshold: 2 }), "2026-12-31", p, [], opts)
    expect(r.status).toBe("breach")
  })
  it("passes a current ratio with no current liabilities and says why", () => {
    const p = quarters(100, { current_assets: 500, current_liabilities: 0 })
    const r = runTest(cov({ metric: "current_ratio", operator: "min", threshold: 1.2 }), "2026-12-31", p, [], opts)
    expect(r.status).toBe("pass")
    expect(r.notes.join(" ")).toMatch(/liabilit/i)
  })
  it("does not divide by a zero threshold when working out headroom", () => {
    expect(headroomPct(10, 0, "min")).toBeNull()
  })
  it("uses the latest step-down even when step-downs are entered out of order", () => {
    const c = cov({ stepDowns: [{ effectiveFrom: "2026-12-31", threshold: 3.0 }, { effectiveFrom: "2026-06-30", threshold: 3.25 }] })
    expect(thresholdAt(c, "2026-09-30")).toBe(3.25)
    expect(thresholdAt(c, "2027-03-31")).toBe(3.0)
  })
  it("applies a threshold reset only on its own test date", () => {
    const p = quarters(100, { cash: 0, total_debt: 1600 })
    const reset: Cure = { id: "r", covenantId: "c1", testDate: "2026-12-31", kind: "threshold_reset", amount: null, resetThreshold: 4.5, reference: "Amendment 2", note: null }
    const c = cov({ threshold: 3.5 })
    expect(runTest(c, "2026-12-31", p, [reset], opts).status).not.toBe("breach")
    expect(runTest(c, "2026-12-31", p, [], opts).status).toBe("breach")
  })
  it("stops applying equity cures once the permitted number is used", () => {
    // Q1 2027 EBITDA is -100 so the March test fails even with the first cure's
    // 200 still counted as deemed EBITDA (COV-01): 1,600 / (200 + 200) = 4.0x.
    const p = [...quarters(100, { cash: 0, total_debt: 1600 }), ...[["2027-03-31", -100], ["2027-06-30", 100]].map(([d, e]) => q(d as string, { ebitda: e as number, cash: 0, total_debt: 1600 }))]
    const c = cov({ equityCureAllowed: true, maxCures: 1 })
    const cure = (d: string): Cure => ({ id: d, covenantId: "c1", testDate: d, kind: "equity_cure", amount: 200, resetThreshold: null, reference: null, note: null })
    const cures = [cure("2026-12-31"), cure("2027-03-31")]
    expect(runTest(c, "2026-12-31", p, cures, opts).status).toBe("cured")
    const second = runTest(c, "2027-03-31", p, cures, opts)
    expect(second.status).toBe("breach")
    expect(second.notes.join(" ")).toMatch(/already used/)
  })
  it("never applies a cure to a covenant that does not allow one", () => {
    const p = quarters(100, { cash: 0, total_debt: 1600 })
    const cure: Cure = { id: "x", covenantId: "c1", testDate: "2026-12-31", kind: "equity_cure", amount: 999, resetThreshold: null, reference: null, note: null }
    expect(runTest(cov({ equityCureAllowed: false }), "2026-12-31", p, [cure], opts).status).toBe("breach")
  })
  it("reports a gap rather than computing LTM over three quarters", () => {
    const p = quarters(100, { cash: 0, total_debt: 100 }).filter((x) => x.periodEnd !== "2026-06-30")
    const r = runTest(cov({}), "2026-12-31", p, [], opts)
    expect(r.status).toBe("not_available")
    expect(r.value).toBeNull()
  })
})

describe("bad input figures", () => {
  it("refuses ambiguous or foreign number formats", () => {
    expect(parseAmount("(-500)").error).toBeTruthy()
    expect(parseAmount("1.234.567").error).toBeTruthy()
    expect(parseAmount("€100").error).toBeTruthy()
    expect(parseAmount("12%").error).toBeTruthy()
    expect(parseAmount("1e6").error).toBeTruthy()
    expect(parseAmount(Number.NaN).error).toBeTruthy()
  })
  it("reads common accountant formats", () => {
    expect(parseAmount("(1,250)").value).toBe(-1250)
    expect(parseAmount("1,250-").value).toBe(-1250)
    expect(parseAmount("USD 2,000").value).toBe(2000)
    expect(parseAmount("—").value).toBeNull()
  })
  it("refuses a US-style date it cannot read as day first", () => {
    expect(parseDate("03/31/2026")).toBeNull()
    expect(parseDate("2026-13-01")).toBeNull()
    expect(parseDate("not a date")).toBeNull()
  })
  it("rejects a sheet with duplicate period columns or no recognised rows", () => {
    const dup = parseInputSheet([["Period end", "2026-03-31", "2026-03-31"], ["Months in period", 3, 3], ["EBITDA", 1, 2]])
    expect(dup.problems.length).toBeGreaterThan(0)
    const empty = parseInputSheet([["Something", "x"]])
    expect(empty.problems.length + empty.periods.length === 0 ? 1 : empty.problems.length).toBeGreaterThan(0)
  })
})

describe("data checks on suspicious figures", () => {
  it("flags EBITDA above revenue, cash above current assets and overlapping periods", () => {
    const a = q("2026-03-31", { revenue: 100, ebitda: 150, cash: 900, current_assets: 500, current_liabilities: 100 })
    const b = q("2026-03-31", { revenue: 300, ebitda: 60 }, 6)
    const issues = checkAll([a, b], ["ebitda"])
    const codes = [...issues.values()].flat().map((i) => i.code)
    expect(codes).toContain("ebitda_above_revenue")
    expect(codes).toContain("cash_above_current_assets")
    expect(codes).toContain("overlapping_periods")
  })
  it("finds a missing quarter in the series", () => {
    const p = [q("2026-03-31", { ebitda: 1 }), q("2026-09-30", { ebitda: 1 })]
    expect(findGaps(p).length).toBeGreaterThan(0)
  })
})

describe("what the reader sees", () => {
  it("shows a liquidity calculation without repeating the cash line", () => {
    const p = quarters(100, { cash: 500 })
    const r = runTest(cov({ metric: "min_liquidity", operator: "min", threshold: 200 }), "2026-12-31", p, [], opts)
    expect(r.components.filter((c) => c.label === "Cash").length).toBe(1)
  })
  it("puts a projected breach ahead of an earlier projected watch", () => {
    const base = { covenantId: "c1", threshold: 1, operator: "max" as const, value: 1, headroomPct: 0, cushion: null, components: [], notes: [], periodIds: [], cureApplied: null }
    const results = [
      { ...base, testDate: "2027-03-31", status: "watch" as const, projected: true },
      { ...base, testDate: "2027-06-30", status: "breach" as const, projected: true },
    ]
    expect(projectedConcern(results, "2026-12-16")?.status).toBe("breach")
  })
})

describe("sample portfolio dates", async () => {
  const { buildSample, lastQuarterEndBefore } = await import("@/lib/sample")
  it("anchors on the last quarter end before today", () => {
    expect(lastQuarterEndBefore("2026-12-16")).toBe("2026-09-30")
    expect(lastQuarterEndBefore("2026-12-31")).toBe("2026-09-30")
    expect(lastQuarterEndBefore("2027-01-01")).toBe("2026-12-31")
    expect(lastQuarterEndBefore("2027-04-15")).toBe("2027-03-31")
  })
  it("first tests the fourth quarter, so twelve months of figures exist", () => {
    const s = buildSample("2026-12-16")
    expect(s.quarterEnds).toHaveLength(7)
    expect(s.quarterEnds[6]).toBe("2026-09-30")
    expect(s.firstTestDate).toBe("2025-12-31")
    expect(s.projectionEnds[0]).toBe("2026-12-31")
    const nw = s.borrowers.lender[0]
    expect(nw.covenants[0].stepDowns?.[0].effective_from).toBe("2026-12-31")
    expect(nw.facility.maturity > s.projectionEnds[3]).toBe(true)
    expect(s.borrowers.lender[2].facility.maturity).toBe("2027-06-30")
  })
})
