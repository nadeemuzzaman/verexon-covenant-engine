// COV-39 (third audit round, hand case H1): fixed charge cover counts rent once.
import { describe, expect, it } from "vitest"
import { runTest } from "@/lib/covenants/engine"
import { covenant, periods } from "./build"

const opts = { today: "2027-06-30", defaultWatchBufferPct: 10 }
const qs = ["2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"]
// Frozen GAAP: EBITDA after rent 80, rent 20, bank interest 10, principal 30.
const frozen = periods(qs.map((end) => ({ end, values: { ebitda: 20, interest_expense: 2.5, scheduled_principal: 7.5, lease_payments: 5, taxes_paid: 0, capex: 0 } })))
// IFRS 16: EBITDA 100, finance costs 15 (incl. lease interest 5), lease principal 15.
const ifrs = periods(qs.map((end) => ({ end, values: { ebitda: 25, interest_expense: 3.75, scheduled_principal: 7.5, lease_payments: 3.75, taxes_paid: 0, capex: 0 } })))
const fccr = (leaseBasis?: "ebitdar" | "ifrs16") => covenant({ metric: "fccr", operator: "min", threshold: 1.5, firstTestDate: "2026-12-31", equityCureAllowed: false, ...(leaseBasis ? { leaseBasis } : {}) } as never)

describe("COV-39 fixed charge cover lease basis", () => {
  it("EBITDAR basis on frozen-GAAP figures: (80 + 20) / (10 + 30 + 20) = 1.67x compliant, not 1.33x Breach", () => {
    const r = runTest(fccr("ebitdar"), "2026-12-31", frozen, [], opts)
    expect(r.value).toBeCloseTo(100 / 60, 4)
    expect(r.status).not.toBe("breach")
    expect(r.components.find((c) => c.label === "LTM rent added back (EBITDAR)")?.value).toBeCloseTo(20, 6)
    expect(r.notes.join(" ")).toMatch(/EBITDAR basis/)
  })
  it("IFRS 16 basis with the principal element entered: 100 / (15 + 30 + 15) = 1.67x", () => {
    const r = runTest(fccr("ifrs16"), "2026-12-31", ifrs, [], opts)
    expect(r.value).toBeCloseTo(100 / 60, 4)
    expect(r.components.some((c) => /lease principal/.test(c.label))).toBe(true)
  })
  it("basis not set: as before (80 / 60 = 1.33x) with a note asking for the basis", () => {
    const r = runTest(fccr(), "2026-12-31", frozen, [], opts)
    expect(r.value).toBeCloseTo(80 / 60, 4)
    expect(r.status).toBe("breach")
    expect(r.notes.join(" ")).toMatch(/lease basis isn't set/)
  })
  it("the basis doesn't touch debt service cover", () => {
    const c = covenant({ metric: "dscr", operator: "min", threshold: 1.5, firstTestDate: "2026-12-31", equityCureAllowed: false, leaseBasis: "ebitdar" } as never)
    expect(runTest(c, "2026-12-31", frozen, [], opts).value).toBeCloseTo(80 / 40, 4)
  })
})
