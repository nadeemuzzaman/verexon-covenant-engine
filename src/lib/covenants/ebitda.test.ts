import { describe, expect, it } from "vitest"
import { ebitdaBridge, nettableCash } from "./ebitda"
import { runTest } from "./engine"
import type { Adjustment, Covenant, EbitdaDefinition, FinancialPeriod } from "./types"

let n = 0
function q(periodEnd: string, values: FinancialPeriod["values"], adjustments: Omit<Adjustment, "id" | "periodId" | "evidence">[] = []): FinancialPeriod {
  const id = `p${++n}`
  return {
    id, borrowerId: "b", periodEnd, periodMonths: 3, isProjection: false, values, source: "manual", issues: [], reviewedAt: null,
    adjustments: adjustments.map((a, i) => ({ ...a, id: `${id}a${i}`, periodId: id, evidence: null })),
  }
}
function def(partial: Partial<EbitdaDefinition>): EbitdaDefinition {
  return { id: "d", facilityId: "f", name: "Consolidated EBITDA", clauseReference: "Clause 1.1", text: null, capPct: null, capBasis: "reported", capAmount: null, categoryRules: {}, cashNettingCap: null, ...partial }
}
const base = { ebitda: 250, cash: 400, total_debt: 3000, interest_expense: 50 }
const year = () => [
  q("2026-03-31", base, [{ category: "restructuring", amount: 60, description: "Site closure" }]),
  q("2026-06-30", base, [{ category: "run_rate_synergies", amount: 100, description: "Procurement savings" }]),
  q("2026-09-30", base, [{ category: "one_off_items", amount: -20, description: "Gain on asset sale" }]),
  q("2026-12-31", { ...base, ebitda_addbacks: 40 }),
]

describe("EBITDA bridge", () => {
  it("keeps the single adjustments line when nothing is itemised and no definition is recorded", () => {
    const p = [q("2026-03-31", { ebitda: 100, ebitda_addbacks: 30 })]
    const b = ebitdaBridge(p, 100, null)
    expect(b.adjustments).toBe(30)
    expect(b.components.map((c) => c.label)).toEqual(["LTM EBITDA (reported)", "Permitted adjustments"])
    expect(b.notes[0]).toContain("30%")
  })
  it("lists itemised categories and the unitemised period figure, uncapped without a definition", () => {
    const b = ebitdaBridge(year(), 1000, null)
    expect(b.adjustments).toBe(60 + 100 - 20 + 40)
    expect(b.components.some((c) => c.label.startsWith("Run-rate"))).toBe(true)
    expect(b.components.some((c) => c.label.includes("not itemised"))).toBe(true)
  })
  it("excludes categories the agreement does not permit, but deductions always count", () => {
    const b = ebitdaBridge(year(), 1000, def({ categoryRules: { run_rate_synergies: { allowed: false, capPct: null, capAmount: null }, one_off_items: { allowed: false, capPct: null, capAmount: null } } }))
    expect(b.adjustments).toBe(60 - 20 + 40)
    expect(b.components.find((c) => c.label.startsWith("Not permitted"))?.value).toBe(-100)
  })
  it("applies a category cap (lower of percent and amount)", () => {
    const b = ebitdaBridge(year(), 1000, def({ categoryRules: { run_rate_synergies: { allowed: true, capPct: 5, capAmount: 80 } } }))
    expect(b.adjustments).toBe(60 + 50 - 20 + 40)
    expect(b.components.find((c) => c.label.startsWith("Above the agreement's cap"))?.value).toBe(-50)
  })
  it("applies an overall cap as a percent of reported EBITDA", () => {
    const b = ebitdaBridge(year(), 1000, def({ capPct: 15 }))
    // Positive add-backs 200, capped at 150; the 20 deduction still counts.
    expect(b.adjustments).toBe(150 - 20)
    expect(b.components.find((c) => c.label.includes("overall"))?.value).toBe(-50)
  })
  it("solves an overall cap on EBITDA after adjustments", () => {
    const b = ebitdaBridge(year(), 1000, def({ capPct: 15, capBasis: "adjusted" }))
    // x <= 0.15 * (1000 - 20 + x)  =>  x <= 147/0.85
    const cap = (0.15 * 980) / 0.85
    expect(b.adjustments).toBeCloseTo(cap - 20, 6)
    expect(cap / (1000 - 20 + cap)).toBeCloseTo(0.15, 9)
  })
  it("takes the lower of the overall percent and amount caps", () => {
    const b = ebitdaBridge(year(), 1000, def({ capPct: 25, capAmount: 120 }))
    expect(b.adjustments).toBe(120 - 20)
  })
  it("allows no add-backs under percentage caps when reported EBITDA is negative", () => {
    const p = [q("2026-03-31", { ebitda: -50 }, [{ category: "restructuring", amount: 30, description: "x" }])]
    const b = ebitdaBridge(p, -50, def({ capPct: 20 }))
    expect(b.adjustments).toBe(0)
    expect(b.notes.join(" ")).toContain("zero or negative")
  })
  it("caps cash netting", () => {
    expect(nettableCash(400, def({ cashNettingCap: 250 }))).toEqual({ cash: 250, capped: true })
    expect(nettableCash(100, def({ cashNettingCap: 250 }))).toEqual({ cash: 100, capped: false })
  })
})

describe("covenant tested on the agreement's definition", () => {
  const cov: Covenant = {
    id: "c1", facilityId: "f", metric: "net_leverage", operator: "max", label: null, threshold: 3.0, stepDowns: [],
    frequency: "quarterly", firstTestDate: "2026-12-31", watchBufferPct: 0, equityCureAllowed: false, maxCures: 0,
    definition: null, clauseReference: null, active: true,
  }
  const opts = { today: "2027-01-15", defaultWatchBufferPct: 0 }
  it("passes on uncapped add-backs and breaches once the agreement's cap applies", () => {
    // Net debt 3000 - 400 = 2600. Uncapped EBITDA 1180 -> 2.20x; capped at 10% -> 1080 -> 2.41x; with cash netting capped at 0 -> 3000/1080 = 2.78x.
    const loose = runTest(cov, "2026-12-31", year(), [], opts)
    expect(loose.value).toBeCloseTo(2600 / 1180, 6)
    const capped = runTest({ ...cov, ebitdaDefinition: def({ capPct: 10, cashNettingCap: 0 }) }, "2026-12-31", year(), [], opts)
    expect(capped.value).toBeCloseTo(3000 / (1000 + 100 - 20), 6)
    expect(capped.components.map((c) => c.label)).toContain("Above the agreement's overall add-back cap")
    expect(capped.notes.join(" ")).toContain("Consolidated EBITDA (Clause 1.1)")
    const tight = runTest({ ...cov, threshold: 2.5, ebitdaDefinition: def({ capPct: 10, cashNettingCap: 0 }) }, "2026-12-31", year(), [], opts)
    expect(tight.status).toBe("breach")
  })
})
