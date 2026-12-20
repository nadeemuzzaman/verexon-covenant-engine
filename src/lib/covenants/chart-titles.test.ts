import { describe, expect, it } from "vitest"
import { exposureTitle, headroomTitle } from "./chart-titles"

describe("headroomTitle", () => {
  it("names breaches first", () => {
    expect(headroomTitle([{ name: "Leverage", headroom: -0.05 }, { name: "Cover", headroom: 0.4 }], 0.15)).toBe("1 covenant is in breach; the tightest is Leverage")
  })
  it("counts covenants inside the buffer", () => {
    expect(headroomTitle([{ name: "Leverage", headroom: 0.1 }, { name: "Cover", headroom: 0.12 }, { name: "DSCR", headroom: 0.5 }], 0.15)).toBe("2 covenants are inside the 15% watch buffer; the tightest is Leverage at 10%")
  })
  it("says when all are clear", () => {
    expect(headroomTitle([{ name: "Cover", headroom: 0.4 }], 0.15)).toBe("Every covenant clears the 15% watch buffer; the tightest is Cover at 40%")
  })
  it("falls back to a plain title with no data", () => {
    expect(headroomTitle([], 0.15)).toBe("Headroom at the latest test")
  })
})

describe("exposureTitle", () => {
  const fmt = (v: number) => `${v}m`
  it("states the share at risk", () => {
    expect(exposureTitle([{ compliant: 60, watch: 30, breach: 10, unknown: 0 }], fmt)).toBe("40m of 100m outstanding (40%) sits with facilities on watch or in breach")
  })
  it("says when nothing is at risk", () => {
    expect(exposureTitle([{ compliant: 50, watch: 0, breach: 0, unknown: 5 }], fmt)).toBe("All 55m outstanding sits with facilities that are compliant or awaiting data")
  })
})
