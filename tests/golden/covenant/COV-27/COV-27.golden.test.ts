// COV-27 golden: for test dates in the first year after closing, finance charges (and DSCR debt
// service) are those since closing, annualised, not the LTM sum that mixes in the pre-closing
// capital structure. FAILS on main 99cd76d; PASSES once annualisation is supported
// (proposed field Covenant.annualiseFrom).
import { describe, expect, it } from "vitest"
import { runTest } from "@/lib/covenants/engine"
import { covenant, periods } from "../_lib/build"
import input from "./input.json"
import expected from "./expected.json"

const opts = { today: input.today, defaultWatchBufferPct: 15 }
const ps = periods(input.periods as never)

describe("COV-27 annualised finance charges after closing", () => {
  for (const [date, exp] of Object.entries(expected.interestCover)) {
    it(`interest cover at ${date}`, () => {
      const r = runTest(covenant(input.covenantICR as never), date, ps, [], opts)
      expect(r.status, `value ${r.value}`).toBe(exp.status)
      expect(Math.abs((r.value as number) - exp.value)).toBeLessThanOrEqual(expected.tolerance)
    })
  }
  for (const [date, exp] of Object.entries(expected.dscr)) {
    it(`DSCR at ${date}`, () => {
      const r = runTest(covenant(input.covenantDSCR as never), date, ps, [], opts)
      expect(exp.status).toContain(r.status)
      expect(Math.abs((r.value as number) - exp.value), `value ${r.value}`).toBeLessThanOrEqual(expected.tolerance)
    })
  }
})
