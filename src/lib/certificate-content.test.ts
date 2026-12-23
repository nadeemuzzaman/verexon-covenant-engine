import { describe, expect, it } from "vitest"
import { sameCertifiedContent } from "./certificate-content"

const fresh = {
  testDate: "2026-09-30",
  facility: { name: "Senior", outstanding: 45_000_000 },
  periods: [{ id: "p1", periodEnd: "2026-09-30", values: { ebitda: 25, cash: undefined } }],
  results: [{ label: "Net leverage", status: "breach", value: 4.5, notes: ["a"] }],
  preparedFor: "Acme",
}

describe("sameCertifiedContent (COV-03)", () => {
  it("matches the same content with keys in another order, as jsonb returns it", () => {
    const stored = {
      results: [{ value: 4.5, status: "breach", notes: ["a"], label: "Net leverage" }],
      periods: [{ values: { ebitda: 25 }, periodEnd: "2026-09-30", id: "p1" }],
      facility: { outstanding: 45_000_000, name: "Senior" },
      testDate: "2026-09-30",
      preparedFor: "Renamed Co",
    }
    expect(sameCertifiedContent(stored, fresh)).toBe(true)
  })
  it("flags a forged result", () => {
    const forged = { ...fresh, results: [{ ...fresh.results[0], status: "pass" }] }
    expect(sameCertifiedContent(forged, fresh)).toBe(false)
  })
  it("flags changed periods, facility or date", () => {
    expect(sameCertifiedContent({ ...fresh, testDate: "2026-06-30" }, fresh)).toBe(false)
    expect(sameCertifiedContent({ ...fresh, facility: { name: "Senior", outstanding: 1 } }, fresh)).toBe(false)
    expect(sameCertifiedContent({ ...fresh, periods: [] }, fresh)).toBe(false)
  })
  it("treats a missing snapshot as different", () => {
    expect(sameCertifiedContent(null, fresh)).toBe(false)
  })
})
