import { describe, expect, it } from "vitest"
import { parseAmount, parseCsv, parseDate, parseInputSheet } from "./parse"
import { checkPeriod } from "./data-quality"
import type { FinancialPeriod } from "./types"

describe("amounts and dates", () => {
  it("reads accountant formats", () => {
    expect(parseAmount("(1,234.50)").value).toBe(-1234.5)
    expect(parseAmount("$2,000").value).toBe(2000)
    expect(parseAmount("-").value).toBeNull()
    expect(parseAmount("USD 1 000").value).toBe(1000)
    expect(parseAmount("12abc").error).toBeTruthy()
  })
  it("reads dates and normalises to month end", () => {
    expect(parseDate("2026-03-15")).toBe("2026-03-31")
    expect(parseDate("30/06/2026")).toBe("2026-06-30")
    expect(parseDate("Sep 2026")).toBe("2026-09-30")
    expect(parseDate(46112)).toBe("2026-03-31")
    expect(parseDate("Q1")).toBeNull()
  })
})

describe("sheet", () => {
  const csv = [
    "Period end,2026-03-31,2026-06-30,2026-06-30",
    "Months in period,3,3,3",
    "Units,thousands",
    "Revenue,\"1,200\",\"1,300\",1",
    "EBITDA,(50),200,1",
    "Interest expense,30,30,1",
    "Headcount,40,42,1",
  ].join("\n")
  it("reads periods, applies declared units and rejects duplicates", () => {
    const r = parseInputSheet(parseCsv(csv))
    expect(r.units).toBe("thousands")
    expect(r.problems.some((p) => p.severity === "error" && p.message.includes("Same period"))).toBe(true)
    expect(r.periods[0].values.revenue).toBe(1_200_000)
    expect(r.periods[0].values.ebitda).toBe(-50_000)
    expect(r.unrecognisedRows).toEqual(["Headcount"])
  })
  it("errors on a bad cell instead of guessing", () => {
    const r = parseInputSheet(parseCsv("Period end,2026-03-31\nMonths in period,3\nRevenue,abc"))
    expect(r.problems.some((p) => p.severity === "error" && p.where === "B3")).toBe(true)
  })
  it("requires a period end row", () => {
    expect(parseInputSheet(parseCsv("Revenue,1")).problems[0].severity).toBe("error")
  })
})

describe("data checks", () => {
  const base = (values: FinancialPeriod["values"], id = "a", periodEnd = "2026-06-30"): FinancialPeriod => ({
    id, borrowerId: "b", periodEnd, periodMonths: 3, isProjection: false, values, source: "manual", issues: [], reviewedAt: null,
  })
  it("flags negative outflows, missing required inputs, jumps and implausible interest", () => {
    const prior = base({ revenue: 100, ebitda: 10 }, "p", "2026-03-31")
    const p = base({ revenue: 500, ebitda: 60, interest_expense: -5, total_debt: 1000 })
    const codes = checkPeriod(p, [prior, p], ["cash"]).map((i) => i.code)
    expect(codes).toEqual(expect.arrayContaining(["missing_required", "negative_outflow", "implausible_jump"]))
    const rate = checkPeriod(base({ interest_expense: 200, total_debt: 1000 }), [], []).map((i) => i.code)
    expect(rate).toContain("implausible_interest_rate")
  })
})
