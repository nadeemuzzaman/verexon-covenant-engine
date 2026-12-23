// COV-R3-06 (audit re-check 3): cure notes and the carry setting for cash-flow covenants.
import { describe, expect, it } from "vitest"
import { runTest } from "@/lib/covenants/engine"
import { covenant, cures, periods } from "./build"

const opts = { today: "2026-12-31", defaultWatchBufferPct: 10 }
const quarters = ["2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31"]
const lev = periods(quarters.map((end) => ({ end, values: { ebitda: 25, total_debt: 450, cash: 0 } })))
const cure = (amount: number, testDate = "2025-12-31") => cures([{ testDate, kind: "equity_cure", amount, resetThreshold: null, reference: "Cure notice", note: null } as never])

describe("COV-R3-06 insufficient cure note", () => {
  it("debt cure of 20 on net debt 450 and EBITDA 100: 4.30x after the cure, 50 needed (30 more)", () => {
    const c = covenant({ metric: "net_leverage", threshold: 4, firstTestDate: "2025-12-31", cureType: "debt" } as never)
    const r = runTest(c, "2025-12-31", lev, cure(20), opts)
    expect(r.status).toBe("breach")
    expect(r.value).toBeCloseTo(4.3, 2)
    const note = r.notes.join(" ")
    expect(note).toMatch(/is not enough to restore compliance/)
    expect(note).toMatch(/result after the cure is 4\.30x against a maximum of 4\.00x/)
    expect(note).toMatch(/A cure of at least 50 \(30 more\) would have been needed/)
  })
  it("EBITDA cure of 10: 450 / 110 = 4.09x, at least 13 needed (450 / 4 = 112.5 EBITDA)", () => {
    const c = covenant({ metric: "net_leverage", threshold: 4, firstTestDate: "2025-12-31" } as never)
    const r = runTest(c, "2025-12-31", lev, cure(10), opts)
    expect(r.status).toBe("breach")
    expect(r.value).toBeCloseTo(450 / 110, 4)
    expect(r.notes.join(" ")).toMatch(/at least 13 \(3 more\)/)
  })
  it("a sufficient cure is noted as before", () => {
    const c = covenant({ metric: "net_leverage", threshold: 4, firstTestDate: "2025-12-31" } as never)
    const r = runTest(c, "2025-12-31", lev, cure(13), opts)
    expect(r.status).toBe("cured")
    expect(r.notes.join(" ")).toMatch(/Equity cure of 13 applied as deemed EBITDA/)
  })
})

describe("COV-R3-06 debt cure label on total leverage", () => {
  it("total leverage: the cure is applied to repay debt (note and treatment match the bridge)", () => {
    const c = covenant({ metric: "total_leverage", threshold: 4, firstTestDate: "2025-12-31", cureType: "debt" } as never)
    const r = runTest(c, "2025-12-31", lev, cure(60), opts)
    expect(r.status).toBe("cured")
    expect(r.cureApplied?.treatment).toBe("debt")
    expect(r.notes.join(" ")).toMatch(/applied to repay debt/)
    expect(r.components.some((x) => x.label === "Equity cure applied to repay debt")).toBe(true)
  })
  it("net leverage: the cure reduces net debt", () => {
    const c = covenant({ metric: "net_leverage", threshold: 4, firstTestDate: "2025-12-31", cureType: "debt" } as never)
    const r = runTest(c, "2025-12-31", lev, cure(60), opts)
    expect(r.cureApplied?.treatment).toBe("net_debt")
    expect(r.notes.join(" ")).toMatch(/applied to reduce net debt/)
  })
})

describe("COV-R3-06 carry of cures into cash-flow covenants", () => {
  // DSCR: EBITDA 100, debt service 60 = 1.67x against a 1.80x minimum; a cure of 10 gives 1.83x.
  const ds = periods(quarters.map((end) => ({ end, values: { ebitda: 25, interest_expense: 5, scheduled_principal: 10, taxes_paid: 0, capex: 0 } })))
  it("carries by default: the next test keeps the deemed EBITDA (1.83x)", () => {
    const c = covenant({ metric: "dscr", operator: "min", threshold: 1.8, firstTestDate: "2025-12-31" } as never)
    expect(runTest(c, "2025-12-31", ds, cure(10), opts).status).toBe("cured")
    const next = runTest(c, "2026-03-31", ds, cure(10), opts)
    expect(next.value).toBeCloseTo(110 / 60, 4)
    expect(next.carriedCures).toHaveLength(1)
  })
  it("limited to the cured period: the next test is 1.67x, a breach", () => {
    const c = covenant({ metric: "dscr", operator: "min", threshold: 1.8, firstTestDate: "2025-12-31", cureCarryForward: false } as never)
    expect(runTest(c, "2025-12-31", ds, cure(10), opts).status).toBe("cured")
    const next = runTest(c, "2026-03-31", ds, cure(10), opts)
    expect(next.value).toBeCloseTo(100 / 60, 4)
    expect(next.status).toBe("breach")
    expect(next.carriedCures).toHaveLength(0)
  })
  it("the setting doesn't touch leverage, where the cure always carries (COV-01)", () => {
    const c = covenant({ metric: "net_leverage", threshold: 4, firstTestDate: "2025-12-31", cureCarryForward: false } as never)
    expect(runTest(c, "2026-03-31", lev, cure(20), opts).carriedCures).toHaveLength(1)
  })
})
