// COV-28 golden: run-rate synergies are a test-date figure. They must not accumulate across the
// quarters of the LTM window. FAILS on main 99cd76d (every period's claim is summed into the LTM);
// PASSES once test-date adjustments are modelled (see input.json proposedSemantics).
import { describe, expect, it } from "vitest"
import { runTest } from "@/lib/covenants/engine"
import { covenant, periods } from "../_lib/build"
import input from "./input.json"
import expected from "./expected.json"

const opts = { today: input.today, defaultWatchBufferPct: 15 }
const adj = (r: ReturnType<typeof runTest>) => r.components.find((c) => c.label === "LTM adjusted EBITDA")?.value ?? null

describe("COV-28 test-date adjustments", () => {
  // Proposed flag: mark synergy claims as test-date figures (ignored by main).
  const marked = input.periods.map((p) => ({ ...p, adjustments: (p.adjustments ?? []).map((a) => ({ ...a, basis: "test_date" })) }))
  const ps = periods(marked as never)
  for (const date of ["2026-12-31", "2027-03-31"] as const) {
    it(`${date}: only the claim made at the test date counts`, () => {
      const r = runTest(covenant(input.covenant as never), date, ps, [], opts)
      const e = expected[date]
      expect(adj(r), `adjusted EBITDA`).toBeCloseTo(e.adjustedEbitda, 9)
      expect(Math.abs((r.value as number) - e.value)).toBeLessThanOrEqual(expected.tolerance)
      expect(e.status).toContain(r.status)
    })
  }
  it("the same LTM claim entered on every quarter is not counted four times", () => {
    const every = input.periods.slice(0, 4).map((p) => ({ ...p, adjustments: [{ category: "run_rate_synergies", amount: 10, description: "LTM run-rate claim", evidence: null, basis: "test_date" }] }))
    const r = runTest(covenant(input.covenant as never), "2026-12-31", periods(every as never), [], opts)
    expect(adj(r)).toBeCloseTo(expected["everyQuarter_2026-12-31"].adjustedEbitda, 9)
  })
})
