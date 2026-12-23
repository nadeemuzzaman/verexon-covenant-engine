// COV-R3-03 (audit re-check 3, hand case H2b): cure cash still held at a later
// test is not counted twice (deemed EBITDA and lower net debt).
import { describe, expect, it } from "vitest"
import { runTest } from "@/lib/covenants/engine"
import { covenant, cures, periods } from "./build"

const v = (cash: number) => ({ ebitda: 25, total_debt: 450, cash })
const opts = { today: "2026-12-31", defaultWatchBufferPct: 10 }
const c = covenant({ metric: "net_leverage", threshold: 4, stepDowns: [{ effectiveFrom: "2026-03-31", threshold: 3.6 }], firstTestDate: "2025-12-31", maxCures: 2 } as never)
const k = cures([{ testDate: "2025-12-31", kind: "equity_cure", amount: 20, resetThreshold: null, reference: "Cure", note: null } as never])

describe("COV-R3-03 cure cash counted once", () => {
  it("cure received after the test date and held as cash: the next test is 450/120 = 3.75x Breach, not 3.58x Watch", () => {
    const ps = periods([["2025-03-31", 0], ["2025-06-30", 0], ["2025-09-30", 0], ["2025-12-31", 0], ["2026-03-31", 20]].map(([e, cash]) => ({ end: e as string, values: v(cash as number) })))
    const own = runTest(c, "2025-12-31", ps, k, opts)
    expect(own.status).toBe("cured")
    const next = runTest(c, "2026-03-31", ps, k, opts)
    expect(next.value).toBeCloseTo(3.75, 2)
    expect(next.status).toBe("breach")
    expect(next.notes.join(" ")).toMatch(/already counted as deemed EBITDA/)
  })
  it("other cash is still netted: only the cure amount is disregarded", () => {
    const ps = periods([["2025-03-31", 0], ["2025-06-30", 0], ["2025-09-30", 0], ["2025-12-31", 0], ["2026-03-31", 50]].map(([e, cash]) => ({ end: e as string, values: v(cash as number) })))
    const next = runTest(c, "2026-03-31", ps, k, opts)
    expect(next.value).toBeCloseTo((450 - 30) / 120, 2)
  })
  it("no carried cure: cash is netted as before", () => {
    const ps = periods([["2025-03-31", 0], ["2025-06-30", 0], ["2025-09-30", 0], ["2025-12-31", 0], ["2026-03-31", 20]].map(([e, cash]) => ({ end: e as string, values: v(cash as number) })))
    const next = runTest(c, "2026-03-31", ps, cures([]), opts)
    expect(next.value).toBeCloseTo((450 - 20) / 100, 2)
  })
})
