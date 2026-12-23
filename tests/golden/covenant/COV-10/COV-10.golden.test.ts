// COV-10 golden: cure limits count only applied cures; consecutive cures can be barred;
// a cure recorded on a covenant that can't be cured is flagged, not silently ignored.
// FAILS on main 99cd76d; PASSES once fixed (uses proposed field Covenant.noConsecutiveCures).
import { describe, expect, it } from "vitest"
import { runTest } from "@/lib/covenants/engine"
import { covenant, cures, periods } from "../_lib/build"
import input from "./input.json"
import expected from "./expected.json"

const opts = { today: input.today, defaultWatchBufferPct: 15 }

describe("COV-10 cure limits", () => {
  const A = input.caseA_unusedCure
  const psA = periods(A.periods as never)
  it("A: a recorded cure that was not needed does not use up the only permitted cure", () => {
    const dec = runTest(covenant(A.covenant as never), "2025-12-31", psA, cures(A.cures as never), opts)
    expect(dec.status).toBe(expected.caseA["2025-12-31"].status)
    expect(dec.cureApplied).toBeNull()
    const mar = runTest(covenant(A.covenant as never), "2026-03-31", psA, cures(A.cures as never), opts)
    expect(mar.status).toBe(expected.caseA["2026-03-31"].status)
    expect(mar.value).toBeCloseTo(expected.caseA["2026-03-31"].value, 9)
  })
  it("B: a cure in the quarter straight after a cure is refused when the agreement bars consecutive cures", () => {
    const B = input.caseB_consecutive
    const psB = periods(B.periods as never)
    const sep = runTest(covenant(B.covenant as never), "2025-09-30", psB, cures(B.cures as never), opts)
    expect(sep.status).toBe(expected.caseB["2025-09-30"].status)
    const dec = runTest(covenant(B.covenant as never), "2025-12-31", psB, cures(B.cures as never), opts)
    expect(dec.status).toBe(expected.caseB["2025-12-31"].status)
    expect(dec.notes.join(" ")).toMatch(new RegExp(expected.caseB["2025-12-31"].noteMatches, "i"))
  })
  it("C: a cure recorded on a covenant with no cure mechanism is flagged", () => {
    const C = input.caseC_uncurable
    const r = runTest(covenant(C.covenant as never), "2025-12-31", periods(C.periods as never), cures(C.cures as never), opts)
    expect(r.status).toBe(expected.caseC["2025-12-31"].status)
    expect(r.notes.join(" ")).toMatch(new RegExp(expected.caseC["2025-12-31"].noteMatches, "i"))
  })
})
