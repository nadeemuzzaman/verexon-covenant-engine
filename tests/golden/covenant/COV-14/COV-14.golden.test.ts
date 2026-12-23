// COV-14 golden: forward headroom must accrete payment-in-kind interest to debt.
// FAILS on main 99cd76d (project() moves debt only by scheduled principal); PASSES once PIK is modelled.
// Uses proposed driver Drivers.pikRatePct; rename here if the fix passes the facility's PIK terms differently.
import { describe, expect, it } from "vitest"
import { runTest } from "@/lib/covenants/engine"
import { baseline, project } from "@/lib/covenants/forecast"
import { covenant, periods } from "../_lib/build"
import input from "./input.json"
import expected from "./expected.json"

describe("COV-14 PIK in forward headroom", () => {
  const ps = periods(input.periods as never)
  const base = baseline(ps)
  if ("error" in base) throw new Error(base.error)
  const f = project(base, { ...base.drivers, ...input.drivers } as never, "b1")
  it("debt accretes by PIK each projected quarter", () => {
    for (const [end, debt] of Object.entries(expected.debtByQuarter)) {
      const q = f.find((p) => p.periodEnd === end)
      expect(q, end).toBeDefined()
      expect(Math.abs((q!.values.total_debt as number) - debt), `${end} debt ${q!.values.total_debt}`).toBeLessThanOrEqual(expected.toleranceDebt)
    }
  })
  it("projected net leverage at 31 Dec 2027 includes accreted PIK", () => {
    const r = runTest(covenant({ metric: "net_leverage", threshold: 12, firstTestDate: "2026-12-31" }), "2027-12-31", [...ps, ...f], [], { today: "2027-01-05", defaultWatchBufferPct: 15 })
    expect(Math.abs((r.value as number) - expected.netLeverage_2027_12_31), `value ${r.value}`).toBeLessThanOrEqual(expected.toleranceRatio)
  })
})
