import { describe, expect, it } from "vitest"
import { compareResults, reissueNote, valueChanged } from "@/lib/stale-compare"

const r = (covenantId: string, status: "pass" | "breach" | "cured", value: number | null) => ({ covenantId, label: `Covenant ${covenantId}`, metric: "net_leverage" as const, status, value })

describe("stale certificates (COV-R3-04)", () => {
  it("a certificate that still matches has no lines", () => {
    expect(compareResults([r("a", "pass", 3.5)], () => ({ status: "pass", value: 3.5 + 1e-12 }))).toEqual([])
  })
  it("a post-cure breach now calculated as compliant is listed with both results", () => {
    const lines = compareResults([r("a", "breach", 4.2), r("b", "pass", 2)], (id) => (id === "a" ? { status: "pass", value: 3.4 } : { status: "pass", value: 2 }))
    expect(lines).toEqual([{ label: "Covenant a", metric: "net_leverage", storedStatus: "breach", storedValue: 4.2, freshStatus: "pass", freshValue: 3.4 }])
  })
  it("a changed value with the same status is listed", () => {
    expect(compareResults([r("a", "pass", 3.5)], () => ({ status: "pass", value: 3.4 }))).toHaveLength(1)
  })
  it("a deleted covenant is listed with no fresh result", () => {
    expect(compareResults([r("a", "pass", 3.5)], () => null)[0]).toMatchObject({ freshStatus: null, freshValue: null })
  })
  it("value comparison ignores floating-point noise only", () => {
    expect(valueChanged(1000000, 1000000.0000000001)).toBe(false)
    expect(valueChanged(1000000, 1000001)).toBe(true)
    expect(valueChanged(null, null)).toBe(false)
    expect(valueChanged(null, 1)).toBe(true)
  })
  it("the reissue note names the test date", () => {
    expect(reissueNote("31 Mar 2026")).toMatch(/31 Mar 2026.*reissued/)
  })
})
