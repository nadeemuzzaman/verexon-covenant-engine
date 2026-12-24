// COV-R9-02 golden (re-check 9, 23 Dec 2026): annualisation after a mid-quarter closing.
// FAILS on covenant-anti-cloning 8492ae1 (3 of 4 dates compliant where the agreement gives a breach).
import { describe, expect, it } from "vitest"
import { runTest } from "@/lib/covenants/engine"
import { covenant, periods } from "../_lib/build"
import input from "./input.json"
import expected from "./expected.json"

const opts = { today: input.today, defaultWatchBufferPct: 15 }
const ps = periods(input.periods as never)

describe("COV-R9-02 annualisation after a mid-quarter closing", () => {
  for (const [date, exp] of Object.entries(expected.interestCover)) {
    it(`interest cover at ${date}`, () => {
      const r = runTest(covenant(input.covenantICR as never), date, ps, [], opts)
      expect(r.status, `value ${r.value}`).toBe(exp.status)
      expect(r.value as number).toBeGreaterThanOrEqual(exp.min)
      expect(r.value as number).toBeLessThanOrEqual(exp.max)
    })
  }
})
