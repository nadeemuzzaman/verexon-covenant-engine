import { describe, expect, it } from "vitest"
import { figureGrade, periodGrade } from "./evidence"

describe("evidence grades", () => {
  it("grades periods by where they came from", () => {
    expect(periodGrade({ source: "upload" })).toBe("documented")
    expect(periodGrade({ source: "cfo_suite" })).toBe("documented")
    expect(periodGrade({ source: "manual" })).toBe("stated")
    expect(periodGrade({ source: "sample" })).toBe("stated")
    expect(periodGrade({ source: "forecast" })).toBe("inference")
  })
  it("takes the weakest grade, and derived figures are inferences", () => {
    expect(figureGrade([{ source: "upload" }, { source: "cfo_suite" }], false)).toBe("documented")
    expect(figureGrade([{ source: "upload" }, { source: "manual" }], false)).toBe("stated")
    expect(figureGrade([{ source: "upload" }], true)).toBe("inference")
    expect(figureGrade([], false)).toBeNull()
  })
})
