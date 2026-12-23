// COV-01 golden: an EBITDA (equity) cure is deemed EBITDA of the cured quarter and stays in
// every LTM test whose window still contains that quarter (LMA / LSTA EBITDA-cure mechanics).
// FAILS on main 99cd76d (the cure counts only on its own test date); PASSES once fixed.
import { describe, expect, it } from "vitest"
import { runTest } from "@/lib/covenants/engine"
import { covenant, cures, periods } from "../_lib/build"
import input from "./input.json"
import expected from "./expected.json"

const opts = { today: input.today, defaultWatchBufferPct: 15 }

describe("COV-01 equity cure carries into later LTM tests", () => {
  const ps = periods(input.periods as never)
  const cov = covenant(input.covenant as never)
  const ks = cures(input.cures as never)
  for (const [date, exp] of Object.entries(expected.netLeverage)) {
    it(`net leverage at ${date}`, () => {
      const r = runTest(cov, date, ps, ks, opts)
      expect(exp.status).toContain(r.status)
      expect(r.value).not.toBeNull()
      expect(Math.abs((r.value as number) - exp.value)).toBeLessThanOrEqual(expected.tolerance)
    })
  }
  it("a cure carried forward does not use up a further cure", () => {
    // Only one cure event exists; with maxCures 1 every carried test must still benefit from it.
    const r = runTest(covenant({ ...(input.covenant as object), maxCures: 1 }), "2026-03-31", ps, ks, opts)
    expect(r.status).not.toBe("breach")
  })
  it("interest cover: EBITDA cure carries into the next quarter", () => {
    const v = input.icrVariant
    const ips = periods(input.periods.slice(0, 5).map((p) => ({ ...p, values: { ebitda: v.ebitdaPerQuarter, interest_expense: v.interestPerQuarter } })) as never)
    const icov = covenant({ ...(input.covenant as object), ...v.covenant } as never)
    for (const [date, exp] of Object.entries(expected.interestCover)) {
      const r = runTest(icov, date, ips, cures(v.cures as never), opts)
      expect(exp.status, `ICR ${date}`).toContain(r.status)
      expect(Math.abs((r.value as number) - exp.value)).toBeLessThanOrEqual(expected.tolerance)
    }
  })
})
