import { describe, expect, it } from "vitest"
import { DEFAULT_APPEARANCE, parseAppearance } from "@/lib/appearance"

describe("appearance preferences", () => {
  it("falls back to defaults for missing or broken values", () => {
    expect(parseAppearance(null)).toEqual(DEFAULT_APPEARANCE)
    expect(parseAppearance("not json")).toEqual(DEFAULT_APPEARANCE)
    expect(parseAppearance('{"density":"huge","reduceMotion":"maybe"}')).toEqual(DEFAULT_APPEARANCE)
  })
  it("keeps valid choices", () => {
    expect(parseAppearance('{"density":"compact","reduceMotion":"on"}')).toEqual({ density: "compact", reduceMotion: "on" })
  })
})
