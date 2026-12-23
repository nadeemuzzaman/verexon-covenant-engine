// COV-29 golden: LTM selection must prefer actual periods over projections covering the same months.
// FAILS on main 99cd76d (the longest period wins, so a 12-month budget beats four actual quarters).
import { describe, expect, it } from "vitest"
import { runTest } from "@/lib/covenants/engine"
import { covenant, periods } from "../_lib/build"
import input from "./input.json"
import expected from "./expected.json"

describe("COV-29 actuals win over projections", () => {
  it("year-end test uses the four actual quarters, not the annual budget", () => {
    const r = runTest(covenant(input.covenant as never), expected.testDate, periods(input.periods as never), [], { today: input.today, defaultWatchBufferPct: 15 })
    expect(r.projected).toBe(expected.projected)
    expect(r.value).toBeCloseTo(expected.value, 9)
    expect(expected.status).toContain(r.status)
  })
})
