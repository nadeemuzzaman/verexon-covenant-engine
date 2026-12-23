// COV-41 (third audit round, hand case H3): items the definition itself sets are
// outside the add-back caps, and the cap base on "EBITDA before add-backs" starts after them.
import { describe, expect, it } from "vitest"
import { runTest } from "@/lib/covenants/engine"
import { covenant, definition, periods } from "./build"

const opts = { today: "2027-06-30", defaultWatchBufferPct: 10 }
const qs = ["2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"]
const run = (adj: { category: string; amount: number }[], capBasis: "reported" | "adjusted" = "reported") => {
  const def = definition({ capPct: 15, capBasis, categoryRules: {} } as never)
  const ps = periods(qs.map((end) => ({ end, values: { ebitda: 25, total_debt: 400, cash: 0 }, adjustments: adj.map((a) => ({ ...a, description: "x", evidence: null, basis: "period" })) as never })))
  return runTest(covenant({ metric: "net_leverage", threshold: 5, firstTestDate: "2026-12-31", equityCureAllowed: false }, def), "2026-12-31", ps, [], opts)
}

describe("COV-41 definitional items", () => {
  it("H3: capitalised development costs -20 as a definitional item, synergies 20, cap 15% of 80 = 12: EBITDA 92, 4.35x (not 95, 4.21x)", () => {
    const r = run([{ category: "definitional", amount: -5 }, { category: "run_rate_synergies", amount: 5 }])
    expect(r.value).toBeCloseTo(400 / 92, 4)
    expect(r.notes.join(" ")).toMatch(/The definition's own items \(\$-20\) are part of EBITDA as defined, not add-backs/)
  })
  it("the same deduction entered as an ordinary adjustment keeps the earlier cap base (95, 4.21x)", () => {
    const r = run([{ category: "other", amount: -5 }, { category: "run_rate_synergies", amount: 5 }])
    expect(r.value).toBeCloseTo(400 / 95, 4)
  })
  it("a positive definitional item (joint-venture dividends received) is never cut by the cap", () => {
    const r = run([{ category: "definitional", amount: 5 }, { category: "run_rate_synergies", amount: 5 }])
    // EBITDA 100 + 20 definitional = 120; synergies 20 capped at 15% of 120 = 18; total 138.
    expect(r.value).toBeCloseTo(400 / 138, 4)
  })
  it("adjusted basis: definitional items are in the base", () => {
    const r = run([{ category: "definitional", amount: -5 }, { category: "run_rate_synergies", amount: 10 }], "adjusted")
    // x <= 15% x (80 + x): x <= 14.12; EBITDA 80 + 14.12 = 94.12.
    expect(r.value).toBeCloseTo(400 / (80 + (0.15 * 80) / 0.85), 3)
  })
})
