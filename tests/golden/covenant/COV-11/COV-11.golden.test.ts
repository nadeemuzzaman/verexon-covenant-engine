// COV-11 golden: figures uploaded in millions must not produce a breach at exactly the threshold.
// FAILS on main 99cd76d (2.015 x 1e6 = 2015000.0000000002 so 5.000000000000001 > 5); PASSES once
// scaled inputs are rounded on import and/or ratios are compared at a stated precision.
import { describe, expect, it } from "vitest"
import { runTest } from "@/lib/covenants/engine"
import { parseInputSheet } from "@/lib/covenants/parse"
import type { FinancialPeriod } from "@/lib/covenants/types"
import { covenant } from "../_lib/build"
import input from "./input.json"
import expected from "./expected.json"

describe("COV-11 floating point at the threshold", () => {
  const parsed = parseInputSheet(input.uploadSheet as never)
  const ps: FinancialPeriod[] = parsed.periods.map((p, i) => ({
    id: `u${i}`, borrowerId: "b1", periodEnd: p.periodEnd, periodMonths: p.periodMonths, isProjection: false,
    source: "upload", issues: [], reviewedAt: "x", values: p.values, adjustments: [],
  }))
  const opts = { today: input.today, defaultWatchBufferPct: 15 }
  it("stores the uploaded amounts at cent precision", () => {
    expect(ps[3].values.total_debt).toBe(expected.storedTotalDebt)
    expect(ps[3].values.ebitda).toBe(expected.storedEbitdaQ4)
  })
  it("total leverage of exactly 5.00x meets a 5.00x maximum", () => {
    const r = runTest(covenant(input.covenants[0] as never), "2025-12-31", ps, [], opts)
    expect(expected.total_leverage.status).toContain(r.status)
    expect(r.value).toBeCloseTo(expected.total_leverage.value, 9)
  })
  it("interest cover of exactly 1.0075x meets a 1.0075x minimum", () => {
    const r = runTest(covenant(input.covenants[1] as never), "2025-12-31", ps, [], opts)
    expect(expected.interest_cover.status).toContain(r.status)
  })
})
