// COV-40 (third audit round, hand case H4): a covenant whose testing frequency changes.
import { describe, expect, it } from "vitest"
import { nextTestDate, runCovenant, testDates } from "@/lib/covenants/engine"
import { covenant, periods } from "./build"

const ps = periods([
  ["2025-03-31", 25], ["2025-06-30", 25], ["2025-09-30", 20], ["2025-12-31", 25],
  ["2026-03-31", 25], ["2026-06-30", 25], ["2026-09-30", 25], ["2026-12-31", 25],
].map(([end, e]) => ({ end: end as string, values: { ebitda: e as number, total_debt: 400, cash: 0 } })))
const opts = { today: "2027-01-15", defaultWatchBufferPct: 10, horizonMonths: 0 }

describe("COV-40 frequency schedule", () => {
  const sched = covenant({ metric: "net_leverage", threshold: 4.1, firstTestDate: "2025-12-31", frequency: "semi_annual", equityCureAllowed: false, frequencyChanges: [{ from: "2026-09-30", frequency: "quarterly" }] } as never)
  it("semi-annual to 30 Jun 2026, then quarterly: no test on 31 Mar 2026, and every quarter from 30 Sep 2026", () => {
    expect(testDates(sched, "2027-03-31")).toEqual(["2025-12-31", "2026-06-30", "2026-09-30", "2026-12-31", "2027-03-31"])
    expect(runCovenant(sched, ps, [], opts).map((r) => r.testDate)).toEqual(["2025-12-31", "2026-06-30", "2026-09-30", "2026-12-31"])
  })
  it("next test date follows the schedule", () => {
    expect(nextTestDate(sched, "2025-12-31")).toBe("2026-06-30")
    expect(nextTestDate(sched, "2026-06-30")).toBe("2026-09-30")
    expect(nextTestDate(sched, "2026-09-30")).toBe("2026-12-31")
  })
  it("quarterly to annual: the change date is the first annual test", () => {
    const c = covenant({ firstTestDate: "2025-03-31", frequency: "quarterly", frequencyChanges: [{ from: "2026-12-31", frequency: "annual" }] } as never)
    expect(testDates(c, "2028-12-31")).toEqual(["2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31", "2027-12-31", "2028-12-31"])
  })
  it("two changes in order", () => {
    const c = covenant({ firstTestDate: "2025-12-31", frequency: "annual", frequencyChanges: [{ from: "2027-03-31", frequency: "monthly" }, { from: "2026-06-30", frequency: "semi_annual" }] } as never)
    expect(testDates(c, "2027-05-31")).toEqual(["2025-12-31", "2026-06-30", "2026-12-31", "2027-03-31", "2027-04-30", "2027-05-31"])
  })
  it("no changes: one frequency as before", () => {
    const c = covenant({ firstTestDate: "2025-12-31", frequency: "quarterly" } as never)
    expect(testDates(c, "2026-06-30")).toEqual(["2025-12-31", "2026-03-31", "2026-06-30"])
  })
})
