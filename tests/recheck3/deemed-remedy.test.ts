// COV-46 (third audit round): "deemed remedied if met at the next test date".
import { describe, expect, it } from "vitest"
import { runCovenant, runTest } from "@/lib/covenants/engine"
import { covenant, periods } from "./build"

// Q3 2025 is weak: LTM at 30 Sep 2025 = 90 (4.44x on 400, max 4.10x). Next quarter: Q4 strong, LTM 105 = 3.81x.
const ps = periods([["2024-12-31", 25], ["2025-03-31", 25], ["2025-06-30", 25], ["2025-09-30", 15], ["2025-12-31", 40]].map(([end, e]) => ({ end: end as string, values: { ebitda: e as number, total_debt: 400, cash: 0 } })))
const base = { metric: "net_leverage", threshold: 4.1, firstTestDate: "2025-09-30", equityCureAllowed: false }

describe("COV-46 deemed remedy", () => {
  it("with the provision: the breach stays a Breach and records the date it was deemed remedied", () => {
    const c = covenant({ ...base, deemedRemedy: true } as never)
    const r = runTest(c, "2025-09-30", ps, [], { today: "2026-03-01", defaultWatchBufferPct: 5 })
    expect(r.status).toBe("breach")
    expect(r.deemedRemediedAt).toBe("2025-12-31")
    expect(r.notes.join(" ")).toMatch(/Deemed remedied: the covenant was met at the next test date \(31 Dec 2025\)/)
    expect(runCovenant(c, ps, [], { today: "2026-03-01", defaultWatchBufferPct: 5, horizonMonths: 0 })[0].deemedRemediedAt).toBe("2025-12-31")
  })
  it("without the provision: nothing changes", () => {
    const r = runTest(covenant(base as never), "2025-09-30", ps, [], { today: "2026-03-01", defaultWatchBufferPct: 5 })
    expect(r.deemedRemediedAt).toBeUndefined()
  })
  it("a next test still in the future (or projected) doesn't remedy", () => {
    const c = covenant({ ...base, deemedRemedy: true } as never)
    expect(runTest(c, "2025-09-30", ps, [], { today: "2025-11-15", defaultWatchBufferPct: 5 }).deemedRemediedAt).toBeUndefined()
    const proj = periods([["2024-12-31", 25], ["2025-03-31", 25], ["2025-06-30", 25], ["2025-09-30", 15]].map(([end, e]) => ({ end: end as string, values: { ebitda: e as number, total_debt: 400, cash: 0 } })).concat([{ end: "2025-12-31", projection: true, values: { ebitda: 40, total_debt: 400, cash: 0 } } as never]))
    expect(runTest(c, "2025-09-30", proj, [], { today: "2026-03-01", defaultWatchBufferPct: 5 }).deemedRemediedAt).toBeUndefined()
  })
  it("a next test that also breaches doesn't remedy", () => {
    const weak = periods([["2024-12-31", 25], ["2025-03-31", 25], ["2025-06-30", 25], ["2025-09-30", 15], ["2025-12-31", 20]].map(([end, e]) => ({ end: end as string, values: { ebitda: e as number, total_debt: 400, cash: 0 } })))
    expect(runTest(covenant({ ...base, deemedRemedy: true } as never), "2025-09-30", weak, [], { today: "2026-03-01", defaultWatchBufferPct: 5 }).deemedRemediedAt).toBeUndefined()
  })
})
