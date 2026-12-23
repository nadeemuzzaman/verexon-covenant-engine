// Golden cases for equity cure mechanics (audit 23 Dec 2026, COV-01 and COV-02).
// Expected values are the auditor's hand calculations in
// audit-2026-12-23/findings.md (tests A and B) and standard LSTA/LMA cure drafting.
import { describe, expect, it } from "vitest"
import { runCovenant, runTest } from "./engine"
import type { Covenant, Cure, FinancialPeriod } from "./types"

let n = 0
function q(periodEnd: string, values: FinancialPeriod["values"]): FinancialPeriod {
  return { id: `cm${++n}`, borrowerId: "b", periodEnd, periodMonths: 3, isProjection: false, values, source: "manual", issues: [], reviewedAt: null }
}
function cov(partial: Partial<Covenant> = {}): Covenant {
  return {
    id: "lev", facilityId: "f", metric: "net_leverage", operator: "max", label: null, threshold: 4, stepDowns: [],
    frequency: "quarterly", firstTestDate: "2025-12-31", watchBufferPct: 5, equityCureAllowed: true, maxCures: 2,
    definition: null, clauseReference: null, active: true, ...partial,
  }
}
function cure(testDate: string, amount: number, covenantId = "lev"): Cure {
  return { id: `cure-${testDate}`, covenantId, testDate, kind: "equity_cure", amount, resetThreshold: null, reference: `Cure notice ${testDate}`, note: null }
}

// EBITDA 25 a quarter (LTM 100), total debt 450, no cash: net debt 450.
const quarters = ["2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31", "2027-03-31"]
const periods = quarters.map((d) => q(d, { ebitda: 25, total_debt: 450, cash: 0 }))
const opts = { today: "2027-04-30", defaultWatchBufferPct: 15, horizonMonths: 0 }

describe("COV-01: an EBITDA cure stays in every LTM test that still contains the cured quarter", () => {
  const results = runCovenant(cov(), periods, [cure("2025-12-31", 20)], opts)
  const at = (d: string) => results.find((r) => r.testDate === d)!

  it("test A, cure date: 450 / (100 + 20) = 3.75x, cured", () => {
    expect(at("2025-12-31").status).toBe("cured")
    expect(at("2025-12-31").value).toBeCloseTo(3.75, 10)
    expect(at("2025-12-31").cureApplied).toMatchObject({ kind: "equity_cure", amount: 20, treatment: "ebitda" })
  })

  it("test A, next quarter (31 Mar 2026): 3.75x and compliant, not a false breach", () => {
    const r = at("2026-03-31")
    expect(r.status).toBe("pass")
    expect(r.value).toBeCloseTo(3.75, 10)
    expect(r.cureApplied).toBeNull()
    expect(r.carriedCures).toEqual([expect.objectContaining({ testDate: "2025-12-31", amount: 20 })])
    expect(r.components).toContainEqual({ label: "Deemed EBITDA from equity cure dated 31 Dec 2025", value: 20 })
    expect(r.components).toContainEqual({ label: "LTM adjusted EBITDA", value: 120 })
    expect(r.notes.join(" ")).toContain("deemed EBITDA from the equity cure at the 31 Dec 2025 test")
  })

  it("the four tests after the cure: three keep the deemed EBITDA, the fourth drops it", () => {
    expect(["2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"].map((d) => [at(d).status, Number(at(d).value?.toFixed(4))])).toEqual([
      ["pass", 3.75],
      ["pass", 3.75],
      ["pass", 3.75],
      // The cured quarter (Q4 2025) has left the twelve months: a real breach.
      ["breach", 4.5],
    ])
    expect(at("2026-12-31").carriedCures).toEqual([])
  })

  it("a single-date run (as used for a certificate) gives the same answer as the full schedule", () => {
    const single = runTest(cov(), "2026-06-30", periods, [cure("2025-12-31", 20)], opts)
    expect(single.status).toBe("pass")
    expect(single.value).toBeCloseTo(3.75, 10)
  })

  it("two cures stack while both cured quarters are in the window", () => {
    // EBITDA falls to 15 in Q3 2026: without the carried 20, LTM 90 + 20 = 110 gives 4.09x.
    const weak = periods.map((p) => (p.periodEnd === "2026-09-30" ? { ...p, values: { ...p.values, ebitda: 15 } } : p))
    const r = runCovenant(cov(), weak, [cure("2025-12-31", 20), cure("2026-09-30", 10)], opts)
    const sep = r.find((x) => x.testDate === "2026-09-30")!
    // 450 / (90 + 20 carried + 10 new) = 3.75x
    expect(sep.status).toBe("cured")
    expect(sep.value).toBeCloseTo(3.75, 10)
    const dec = r.find((x) => x.testDate === "2026-12-31")!
    // Q4 2025 leaves; Q3 2026 cure stays: 450 / (90 + 10) = 4.50x
    expect(dec.carriedCures?.map((c) => c.testDate)).toEqual(["2026-09-30"])
    expect(dec.value).toBeCloseTo(4.5, 10)
    expect(dec.status).toBe("breach")
  })

  it("a cure that did not cure its own test does not carry", () => {
    // A cure of 5 at 31 Dec 2025: 450 / 105 = 4.29x, still a breach, so nothing is deemed EBITDA later.
    const r = runCovenant(cov(), periods, [cure("2025-12-31", 5)], opts)
    expect(r.find((x) => x.testDate === "2025-12-31")!.status).toBe("breach")
    expect(r.find((x) => x.testDate === "2026-03-31")!.carriedCures).toEqual([])
    expect(r.find((x) => x.testDate === "2026-03-31")!.value).toBeCloseTo(4.5, 10)
  })

  it("a cure beyond the permitted number does not carry", () => {
    // EBITDA 20 a quarter, nil in Q1 2026. Dec 2025: 450 / (80 + 40) = 3.75x cured.
    // Mar 2026: 450 / (60 + 40 carried) = 4.50x; the second cure is over the limit of 1.
    const p = periods.map((x) => ({ ...x, values: { ...x.values, ebitda: x.periodEnd === "2026-03-31" ? 0 : 20 } }))
    const r = runCovenant(cov({ maxCures: 1 }), p, [cure("2025-12-31", 40), cure("2026-03-31", 40)], opts)
    const mar = r.find((x) => x.testDate === "2026-03-31")!
    expect(mar.status).toBe("breach")
    expect(mar.cureApplied).toBeNull()
    expect(mar.notes.join(" ")).toContain("already used")
    // Second cure is over the limit: not applied at its own date and never carried.
    expect(r.find((x) => x.testDate === "2026-06-30")!.carriedCures?.map((c) => c.testDate)).toEqual(["2025-12-31"])
  })

  it("monthly tests carry the cure for the twelve month-ends that contain the cured month", () => {
    const months = Array.from({ length: 26 }, (_, i) => {
      const d = new Date(Date.UTC(2025, i + 1, 0)).toISOString().slice(0, 10)
      return { id: `m${i}`, borrowerId: "b", periodEnd: d, periodMonths: 1 as const, isProjection: false, values: { ebitda: 10, total_debt: 500, cash: 0 }, source: "manual" as const, issues: [], reviewedAt: null }
    })
    const c = cov({ frequency: "monthly", firstTestDate: "2025-12-31", threshold: 4 })
    // LTM 120: 500 / 120 = 4.17x breach; cure 10 -> 500 / 130 = 3.85x.
    const r = runCovenant(c, months, [cure("2025-12-31", 10)], { today: "2027-02-28", defaultWatchBufferPct: 1, horizonMonths: 0 })
    const statuses = r.slice(0, 13).map((x) => x.status)
    expect(statuses[0]).toBe("cured")
    expect(statuses.slice(1, 12).every((s) => s === "pass" || s === "watch")).toBe(true)
    expect(statuses[12]).toBe("breach")
  })
})

describe("COV-02: the cure type follows the agreement (deemed EBITDA or debt cure)", () => {
  it("test B, debt cure: (450 - 20) / 100 = 4.30x, still a breach", () => {
    const r = runTest(cov({ cureType: "debt" }), "2025-12-31", periods, [cure("2025-12-31", 20)], opts)
    expect(r.status).toBe("breach")
    // The result shows the ratio after the applied cure (golden COV-02).
    expect(r.value).toBeCloseTo(4.3, 10)
    expect(r.notes.join(" ")).toContain("applied to reduce net debt as the agreement provides, is not enough")
  })

  it("test B, EBITDA cure on the same figures: 450 / 120 = 3.75x, cured", () => {
    const r = runTest(cov({ cureType: "ebitda" }), "2025-12-31", periods, [cure("2025-12-31", 20)], opts)
    expect(r.status).toBe("cured")
    expect(r.value).toBeCloseTo(3.75, 10)
  })

  it("a large enough debt cure cures, shows the net-debt bridge, and applies to that test only", () => {
    const res = runCovenant(cov({ cureType: "debt" }), periods, [cure("2025-12-31", 60)], opts)
    const dec = res.find((x) => x.testDate === "2025-12-31")!
    // (450 - 60) / 100 = 3.90x
    expect(dec.status).toBe("cured")
    expect(dec.value).toBeCloseTo(3.9, 10)
    expect(dec.cureApplied).toMatchObject({ treatment: "net_debt", amount: 60 })
    expect(dec.components).toContainEqual({ label: "Equity cure applied to net debt", value: -60 })
    expect(dec.components).toContainEqual({ label: "Net debt", value: 390 })
    expect(dec.components.find((c) => c.label === "LTM adjusted EBITDA")?.value).toBe(100)
    expect(dec.notes.join(" ")).toContain("applied to reduce net debt")
    // Nothing carries: the next balance sheet shows the debt actually outstanding.
    const mar = res.find((x) => x.testDate === "2026-03-31")!
    expect(mar.carriedCures).toEqual([])
    expect(mar.status).toBe("breach")
    expect(mar.value).toBeCloseTo(4.5, 10)
  })

  it("a debt cure on total leverage repays debt", () => {
    const c = cov({ metric: "total_leverage", cureType: "debt" })
    const r = runTest(c, "2025-12-31", periods, [cure("2025-12-31", 60)], opts)
    expect(r.status).toBe("cured")
    expect(r.value).toBeCloseTo(3.9, 10)
    expect(r.components).toContainEqual({ label: "Equity cure applied to repay debt", value: -60 })
  })

  it("a covenant with no cure type recorded keeps the deemed-EBITDA treatment", () => {
    const r = runTest(cov(), "2025-12-31", periods, [cure("2025-12-31", 20)], opts)
    expect(r.cureApplied?.treatment).toBe("ebitda")
  })

  it("cure type is ignored for non-leverage covenants", () => {
    const ic = cov({ metric: "interest_cover", threshold: 3, cureType: "debt" })
    const p = periods.map((x) => ({ ...x, values: { ...x.values, interest_expense: 10 } }))
    // LTM EBITDA 100 / interest 40 = 2.5x < 3.0x; cure 20 as EBITDA -> 3.0x
    const r = runTest(ic, "2025-12-31", p, [cure("2025-12-31", 20)], opts)
    expect(r.status).toBe("cured")
    expect(r.cureApplied?.treatment).toBe("ebitda")
  })
})
