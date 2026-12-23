// COV-02 golden: a net-debt (cash) cure reduces net debt for the cured test; it is not deemed EBITDA.
// FAILS on main 99cd76d (every leverage cure is added to EBITDA); PASSES once a per-covenant cure type exists.
// Uses the proposed field Covenant.cureType ("ebitda" | "net_debt"); rename here if the fix names it differently.
import { describe, expect, it } from "vitest"
import { runTest } from "@/lib/covenants/engine"
import { covenant, cures, periods } from "../_lib/build"
import input from "./input.json"
import expected from "./expected.json"

const opts = { today: input.today, defaultWatchBufferPct: 15 }
const ps = periods(input.periods as never)
const close = (a: number | null, b: number) => a !== null && Math.abs(a - b) <= expected.tolerance

describe("COV-02 net-debt cure", () => {
  it("cure of 20 applied to net debt leaves a breach (4.30x)", () => {
    const r = runTest(covenant(input.covenantDebtCure as never), "2025-12-31", ps, cures(input.cures as never), opts)
    expect(r.status).toBe(expected.debtCure20.status)
    expect(close(r.value, expected.debtCure20.value), `value ${r.value}`).toBe(true)
  })
  it("cure of 60 applied to net debt cures (3.90x)", () => {
    const r = runTest(covenant(input.covenantDebtCure as never), "2025-12-31", ps, cures(input.bigCure as never), opts)
    expect(r.status).toBe(expected.debtCure60.status)
    expect(close(r.value, expected.debtCure60.value), `value ${r.value}`).toBe(true)
  })
  it("a net-debt cure is not carried into the next test", () => {
    const r = runTest(covenant(input.covenantDebtCure as never), "2026-03-31", ps, cures(input.bigCure as never), opts)
    expect(r.status).toBe(expected.debtCureNextTest.status)
    expect(close(r.value, expected.debtCureNextTest.value)).toBe(true)
  })
  it("regression guard: EBITDA cure still gives 3.75x", () => {
    const r = runTest(covenant(input.covenantEbitdaCure as never), "2025-12-31", ps, cures(input.cures as never), opts)
    expect(r.status).toBe(expected.ebitdaCure20.status)
    expect(close(r.value, expected.ebitdaCure20.value)).toBe(true)
  })
})
