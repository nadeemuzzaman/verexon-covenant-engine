import { describe, expect, it } from "vitest"
import { niceScale } from "./chart-scale"

describe("niceScale", () => {
  it("rounds a ratio axis to whole steps", () => {
    expect(niceScale(0, 4.02)).toEqual({ lo: 0, hi: 5, ticks: [0, 1, 2, 3, 4, 5] })
  })
  it("gives a headroom axis that includes zero and a negative result", () => {
    const s = niceScale(-0.12, 0.65)
    expect(s.ticks).toContain(0)
    expect(s.lo).toBeLessThanOrEqual(-0.12)
    expect(s.hi).toBeGreaterThanOrEqual(0.65)
    expect(s.ticks.length).toBeLessThanOrEqual(7)
  })
  it("handles money and a flat series", () => {
    expect(niceScale(0, 3_290_712).ticks).toEqual([0, 1_000_000, 2_000_000, 3_000_000, 4_000_000])
    expect(niceScale(2, 2).ticks.length).toBeGreaterThan(1)
    expect(niceScale(Number.NaN, 1)).toEqual({ lo: 0, hi: 1, ticks: [0, 1] })
  })
})
