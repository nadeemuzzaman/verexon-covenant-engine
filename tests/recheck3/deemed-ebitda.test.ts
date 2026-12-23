// COV-42 (third audit round, hand case H5): EBITDA the agreement fixes for quarters
// before closing replaces reported EBITDA and is not capped as an add-back.
import { describe, expect, it } from "vitest"
import { runTest } from "@/lib/covenants/engine"
import { covenant, definition, periods } from "./build"

const opts = { today: "2026-06-30", defaultWatchBufferPct: 10 }
const ps = periods([
  { end: "2025-03-31", values: { ebitda: 20, total_debt: 500, cash: 0 } },
  { end: "2025-06-30", values: { ebitda: 20, total_debt: 500, cash: 0 } },
  { end: "2025-09-30", values: { ebitda: 20, total_debt: 500, cash: 0 }, adjustments: [{ category: "other", amount: 4, note: "pre-closing item", basis: "period" } as never] },
  { end: "2025-12-31", values: { ebitda: 30, total_debt: 500, cash: 0 }, adjustments: [{ category: "run_rate_synergies", amount: 15, note: "synergies" } as never] },
])
const deemed = [
  { periodEnd: "2025-03-31", amount: 30, reference: "Schedule 9" },
  { periodEnd: "2025-06-30", amount: 30, reference: "Schedule 9" },
  { periodEnd: "2025-09-30", amount: 30, reference: null },
]

describe("COV-42 deemed EBITDA before closing", () => {
  it("H5: 120 + synergies 15 (cap 15% of 120 = 18) = 135; 500 / 135 = 3.70x compliant, not 4.83x Breach", () => {
    const def = definition({ capPct: 15, capBasis: "reported", categoryRules: {}, clauseReference: "Clause 1.1", deemedEbitda: deemed } as never)
    const c = covenant({ metric: "net_leverage", threshold: 4, firstTestDate: "2025-12-31", equityCureAllowed: false }, def)
    const r = runTest(c, "2025-12-31", ps, [], opts)
    expect(r.value).toBeCloseTo(500 / 135, 4)
    expect(r.status).not.toBe("breach")
    const notes = r.notes.join(" ")
    expect(notes).toMatch(/quarter to 31 Mar 2025 is the \$30 the agreement fixes \(Schedule 9\), in place of \$20 reported/)
    expect(notes).toMatch(/quarter to 30 Sep(t)? 2025 is the \$30 the agreement fixes \(Clause 1\.1\).*own adjustments are left out/)
    expect(r.components.some((x) => /fixes for 3 quarters before closing/.test(x.label))).toBe(true)
  })
  it("a later test whose twelve months no longer include the deemed quarters uses reported figures only", () => {
    const later = periods([
      ...["2025-03-31", "2025-06-30", "2025-09-30"].map((end) => ({ end, values: { ebitda: 20, total_debt: 500, cash: 0 } })),
      ...["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"].map((end) => ({ end, values: { ebitda: 30, total_debt: 500, cash: 0 } })),
    ])
    const def = definition({ deemedEbitda: deemed } as never)
    const c = covenant({ metric: "net_leverage", threshold: 5, firstTestDate: "2025-12-31", equityCureAllowed: false }, def)
    const r = runTest(c, "2026-12-31", later, [], { ...opts, today: "2027-01-31" })
    expect(r.value).toBeCloseTo(500 / 120, 4)
    expect(r.notes.join(" ")).not.toMatch(/agreement fixes/)
  })
  it("a deemed quarter stored as months isn't applied, and a note says so", () => {
    const months = periods(["2025-01-31", "2025-02-28", "2025-03-31", "2025-04-30", "2025-05-31", "2025-06-30", "2025-07-31", "2025-08-31", "2025-09-30", "2025-10-31", "2025-11-30", "2025-12-31"].map((end) => ({ end, months: 1, values: { ebitda: 8, total_debt: 400, cash: 0 } })) as never)
    const def = definition({ deemedEbitda: [{ periodEnd: "2025-03-31", amount: 30, reference: null }] } as never)
    const c = covenant({ metric: "net_leverage", threshold: 5, frequency: "monthly", firstTestDate: "2025-12-31", equityCureAllowed: false }, def)
    const r = runTest(c, "2025-12-31", months, [], opts)
    expect(r.value).toBeCloseTo(400 / 96, 4)
    expect(r.notes.join(" ")).toMatch(/isn't applied: no three-month period/)
  })
  it("debt service cover uses the deemed EBITDA too", () => {
    const dps = periods(["2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31"].map((end, i) => ({ end, values: { ebitda: i < 3 ? 20 : 30, interest_expense: 10, scheduled_principal: 10, taxes_paid: 0, capex: 0 } })))
    const def = definition({ deemedEbitda: deemed } as never)
    const c = covenant({ metric: "dscr", operator: "min", threshold: 1.2, firstTestDate: "2025-12-31", equityCureAllowed: false }, def)
    expect(runTest(c, "2025-12-31", dps, [], opts).value).toBeCloseTo(120 / 80, 4)
  })
})
