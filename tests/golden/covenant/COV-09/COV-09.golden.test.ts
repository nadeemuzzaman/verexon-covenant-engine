// COV-09 golden: the aggregate add-back cap covers only the categories the agreement puts under it.
// FAILS on main 99cd76d (the cap is applied to every positive adjustment); PASSES once
// CategoryRule.countsTowardOverallCap (proposed name) is honoured.
import { describe, expect, it } from "vitest"
import { ebitdaBridge } from "@/lib/covenants/ebitda"
import { runTest } from "@/lib/covenants/engine"
import { covenant, definition, periods } from "../_lib/build"
import input from "./input.json"
import expected from "./expected.json"

function adjusted(c: { definition: object; periods: unknown[] }) {
  const ps = periods(c.periods as never)
  const def = definition(c.definition as never)
  const b = ebitdaBridge(ps, ps.reduce((s, p) => s + (p.values.ebitda as number), 0), def)
  return { bridge: b.reported + b.adjustments, ps, def }
}

describe("COV-09 aggregate cap scope", () => {
  it("case A: pro forma acquisition EBITDA is outside the 15% cap", () => {
    const { bridge } = adjusted(input.caseA)
    expect(Math.abs(bridge - expected.caseA.adjustedEbitda), `bridge ${bridge}`).toBeLessThanOrEqual(expected.tolerance)
  })
  it("case B: 25% aggregate cap over synergies + restructuring only", () => {
    const { bridge, ps, def } = adjusted(input.caseB)
    expect(Math.abs(bridge - expected.caseB.adjustedEbitda), `bridge ${bridge}`).toBeLessThanOrEqual(expected.tolerance)
    // Same figure through the engine (minimum EBITDA covenant).
    const r = runTest(covenant({ metric: "min_ebitda", operator: "min", threshold: 160, firstTestDate: "2025-12-31" }, def), "2025-12-31", ps, [], { today: input.today, defaultWatchBufferPct: 15 })
    expect(Math.abs((r.value as number) - expected.caseB.adjustedEbitda)).toBeLessThanOrEqual(expected.tolerance)
    expect(r.status).not.toBe("breach")
  })
})
