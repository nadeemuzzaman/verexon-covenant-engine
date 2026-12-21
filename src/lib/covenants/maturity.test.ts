import { describe, expect, it } from "vitest"
import { maturityTitle, maturityWall } from "./maturity"

const fmt = (v: number) => `${v}`

describe("maturityWall", () => {
  const w = maturityWall(
    [
      { outstanding: 100, maturityDate: "2027-06-30", status: "active" },
      { outstanding: 50, maturityDate: "2027-12-31", status: "in_default" },
      { outstanding: 200, maturityDate: "2030-03-31", status: "active" },
      { outstanding: 80, maturityDate: "2026-01-31", status: "repaid" },
      { outstanding: 30, maturityDate: null, status: "active" },
      { outstanding: 0, maturityDate: "2028-01-31", status: "active" },
    ],
    "2026-12-21",
  )
  it("groups live exposure by maturity year and leaves out repaid or zero facilities", () => {
    expect(w.buckets).toEqual([
      { year: "2027", outstanding: 150, facilities: 2 },
      { year: "2030", outstanding: 200, facilities: 1 },
    ])
    expect(w.total).toBe(380)
    expect(w.undated).toBe(30)
  })
  it("counts what falls due within 24 months", () => {
    expect(w.dueWithin24m).toBe(150)
    expect(maturityTitle(w, fmt)).toBe("150 of 380 outstanding (39%) matures within 24 months")
  })
  it("names the first maturity when nothing is near", () => {
    const far = maturityWall([{ outstanding: 10, maturityDate: "2031-01-31", status: "active" }], "2026-12-21")
    expect(maturityTitle(far, fmt)).toBe("Nothing matures in the next 24 months; the first maturity is 2031 with 10")
  })
})
