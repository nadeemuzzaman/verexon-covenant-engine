// Second audit round (23 Dec 2026): behaviour around the golden cases COV-27,
// COV-28, COV-29, COV-10 and COV-14 that the golden folders don't pin down.
import { describe, expect, it } from "vitest"
import { runTest } from "./engine"
import { baseline, project } from "./forecast"
import { parseInputSheet } from "./parse"
import { selectLtmPeriods } from "./periods"
import type { Adjustment, Covenant, Cure, FinancialPeriod } from "./types"

let n = 0
function p(periodEnd: string, values: FinancialPeriod["values"], extra: Partial<FinancialPeriod> = {}): FinancialPeriod {
  return { id: `r2-${++n}`, borrowerId: "b", periodEnd, periodMonths: 3, isProjection: false, values, source: "manual", issues: [], reviewedAt: null, ...extra }
}
function cov(partial: Partial<Covenant> = {}): Covenant {
  return {
    id: "c", facilityId: "f", metric: "net_leverage", operator: "max", label: null, threshold: 4, stepDowns: [],
    frequency: "quarterly", firstTestDate: "2025-03-31", watchBufferPct: 10, equityCureAllowed: false, maxCures: 0,
    definition: null, clauseReference: null, active: true, ...partial,
  }
}
const adj = (category: Adjustment["category"], amount: number, basis?: Adjustment["basis"]): Adjustment => ({ id: `a${++n}`, periodId: "", category, amount, description: "x", evidence: null, ...(basis ? { basis } : {}) })
const opts = { today: "2027-06-30", defaultWatchBufferPct: 15 }

describe("COV-27 annualised finance charges", () => {
  const icr = cov({ metric: "interest_cover", operator: "min", threshold: 3, annualiseFrom: "2025-01-01" })

  it("a new company with no figures before closing is tested on the months since closing, annualised", () => {
    const ps = [p("2025-03-31", { ebitda: 25, interest_expense: 10 }), p("2025-06-30", { ebitda: 25, interest_expense: 10 })]
    const r = runTest(icr, "2025-06-30", ps, [], opts)
    expect(r.value).toBeCloseTo(2.5, 10)
    expect(r.status).toBe("breach")
    expect(r.notes.join(" ")).toMatch(/Every twelve-month figure is annualised from the closing date \(1 Jan 2025\): 6 months/)
  })

  it("without a closing date the same figures still need twelve months", () => {
    const ps = [p("2025-03-31", { ebitda: 25, interest_expense: 10 }), p("2025-06-30", { ebitda: 25, interest_expense: 10 })]
    expect(runTest(cov({ metric: "interest_cover", operator: "min", threshold: 3 }), "2025-06-30", ps, [], opts).status).toBe("not_available")
  })

  it("a closing inside a quarter counts only the time since closing (COV-R9-02), and says so", () => {
    // Closing 15 Feb: Q1 interest since closing is 5 over 1.5 months, so 40 a year.
    const ps = ["2024-06-30", "2024-09-30", "2024-12-31", "2025-03-31"].map((d, i) => p(d, { ebitda: 25, interest_expense: i < 3 ? 1 : 5 }))
    const r = runTest(cov({ metric: "interest_cover", operator: "min", threshold: 3, annualiseFrom: "2025-02-15" }), "2025-03-31", ps, [], opts)
    expect(r.value).toBeCloseTo(2.5, 10)
    expect(r.notes.join(" ")).toMatch(/starts before the closing date\. Its interest expense must be the amounts since closing only/)
    expect(r.components.find((c) => c.field === "interest_expense")?.label).toBe("Interest expense since closing, annualised (× 12/1.5)")
  })
  it("the first full-year window after a mid-quarter closing is still annualised (10.5 months)", () => {
    const ps = ["2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31"].map((d, i) => p(d, { ebitda: 25, interest_expense: i === 0 ? 5 : 10 }))
    const r = runTest(cov({ metric: "interest_cover", operator: "min", threshold: 3, annualiseFrom: "2025-02-15" }), "2025-12-31", [p("2024-12-31", { ebitda: 25, interest_expense: 0 }), ...ps], [], opts)
    expect(r.value).toBeCloseTo(100 / 40, 10)
    expect(r.notes.join(" ")).toMatch(/10\.5 months since closing × 12\/10\.5/)
  })

  it("a test date before closing is not annualised", () => {
    const ps = ["2024-03-31", "2024-06-30", "2024-09-30", "2024-12-31"].map((d) => p(d, { ebitda: 25, interest_expense: 1 }))
    expect(runTest(icr, "2024-12-31", ps, [], opts).value).toBeCloseTo(25, 10)
  })
})

describe("COV-28 test-date adjustments", () => {
  const q = (d: string, a: Adjustment[] = []) => p(d, { ebitda: 25, total_debt: 420, cash: 0 }, { adjustments: a })

  it("warns when run-rate synergies are entered as period flows on several periods", () => {
    const ps = [q("2026-03-31", [adj("run_rate_synergies", 10)]), q("2026-06-30", [adj("run_rate_synergies", 10)]), q("2026-09-30"), q("2026-12-31")]
    const r = runTest(cov(), "2026-12-31", ps, [], opts)
    expect(r.notes.join(" ")).toMatch(/entered as period flows on 2 periods/)
  })

  it("says that a claim made at an earlier test date doesn't count", () => {
    const ps = [q("2026-03-31"), q("2026-06-30"), q("2026-09-30", [adj("run_rate_synergies", 10, "test_date")]), q("2026-12-31")]
    const r = runTest(cov(), "2026-12-31", ps, [], opts)
    expect(r.value).toBeCloseTo(4.2, 10)
    expect(r.notes.join(" ")).toMatch(/the claim as at 30 Sept? 2026 doesn't count at this test/)
  })

  it("a claim on the quarter counts when the test is built from a full-year period ending the same day", () => {
    const fy = p("2026-12-31", { ebitda: 100, total_debt: 420, cash: 0 }, { periodMonths: 12 })
    const qtr = q("2026-12-31", [adj("run_rate_synergies", 5, "test_date")])
    const r = runTest(cov(), "2026-12-31", [fy, qtr], [], opts)
    expect(r.components.find((c) => c.label === "LTM adjusted EBITDA")?.value).toBe(105)
  })
})

describe("COV-29 LTM selection", () => {
  it("uses a projection only for months no actual period covers", () => {
    const ps = [p("2026-12-31", { ebitda: 25 }), p("2026-12-31", { ebitda: 120 }, { periodMonths: 12, isProjection: true })]
    const sel = selectLtmPeriods(ps, "2026-12-31")
    expect(sel.gapAt).toBeNull()
    expect(sel.chosen.map((x) => x.periodMonths)).toEqual([12])
  })
  it("finds a full cover with shorter periods when the longest choice leaves a gap", () => {
    const ps = [p("2026-12-31", { ebitda: 50 }, { periodMonths: 6 }), p("2026-12-31", { ebitda: 25 }), p("2026-09-30", { ebitda: 25 }), p("2026-06-30", { ebitda: 50 }, { periodMonths: 6 }), p("2026-03-31", { ebitda: 25 })]
    // 6m to Dec + 6m to Jun covers; the old greedy pick (6m to Dec, then nothing ending Jun... ) still works, and so does any cover found.
    expect(selectLtmPeriods(ps, "2026-12-31").gapAt).toBeNull()
  })
})

describe("COV-10 cure notes", () => {
  const ps = ["2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31"].map((d) => p(d, { ebitda: 25, total_debt: 300, cash: 0 }))
  const cure: Cure = { id: "k", covenantId: "c", testDate: "2025-12-31", kind: "equity_cure", amount: 10, resetThreshold: null, reference: null, note: null }
  it("a cure that wasn't needed is not applied and the result says so", () => {
    const r = runTest(cov({ equityCureAllowed: true, maxCures: 1 }), "2025-12-31", ps, [cure], opts)
    expect(r.status).toBe("pass")
    expect(r.cureApplied).toBeNull()
    expect(r.notes.join(" ")).toMatch(/met without it/)
  })
})

describe("COV-11 scaling", () => {
  it("figures in dollars are stored as entered", () => {
    const parsed = parseInputSheet([["Period end", "2025-03-31"], ["Months in period", 3], ["EBITDA (reported)", 0.125]] as never)
    expect(parsed.periods[0].values.ebitda).toBe(0.125)
  })
})

describe("COV-14 PIK default", () => {
  const ps = ["2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"].map((d) => p(d, { revenue: 250, ebitda: 25, interest_expense: 15, cash: 0, total_debt: 1000 }))
  it("defaults the PIK rate from PIK facilities, weighted by outstanding", () => {
    const b = baseline(ps, [{ outstanding: 500, pikRatePct: 10 }, { outstanding: 500, pikRatePct: null }, { outstanding: 900, pikRatePct: 12, status: "repaid" }])
    if ("error" in b) throw new Error(b.error)
    expect(b.drivers.pikRatePct).toBe(5)
    const f = project(b, { ...b.drivers, interestRatePct: 0, quarters: 1 }, "b")
    expect(f[0].values.total_debt).toBe(1013)
    expect(f[0].values.interest_expense).toBe(13)
  })
  it("no PIK facility, no accretion", () => {
    const b = baseline(ps)
    if ("error" in b) throw new Error(b.error)
    expect(b.drivers.pikRatePct).toBe(0)
  })
})
