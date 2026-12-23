import { describe, expect, it } from "vitest"
import { obligationItems, type Obligation } from "./obligations"

const fac = [{ id: "f1", status: "active" as const }]
const base: Obligation = { id: "o1", facilityId: "f1", label: "Quarterly management accounts", frequency: "quarterly", firstPeriodEnd: "2026-03-31", dueDays: 45, clauseReference: null, active: true }

describe("obligationItems", () => {
  it("lists past period ends with due dates and flags overdue items", () => {
    const items = obligationItems([base], [], fac, "2026-12-23")
    expect(items.map((i) => i.periodEnd)).toEqual(["2026-03-31", "2026-06-30", "2026-09-30"])
    expect(items[2].dueDate).toBe("2026-11-14")
    expect(items[2].status).toBe("overdue")
    expect(items[2].daysLeft).toBe(-39)
  })

  it("marks delivered items on time or late against the due date", () => {
    const items = obligationItems(
      [base],
      [
        { id: "d1", obligationId: "o1", periodEnd: "2026-06-30", deliveredOn: "2026-08-14", note: null },
        { id: "d2", obligationId: "o1", periodEnd: "2026-09-30", deliveredOn: "2026-11-20", note: null },
      ],
      fac,
      "2026-12-23",
    )
    expect(items.find((i) => i.periodEnd === "2026-06-30")?.status).toBe("on_time")
    expect(items.find((i) => i.periodEnd === "2026-09-30")?.status).toBe("late")
  })

  it("flags items due within 14 days as due soon and later ones as upcoming", () => {
    const soon = obligationItems([base], [], fac, "2026-11-05")
    expect(soon.at(-1)?.status).toBe("due_soon")
    const later = obligationItems([{ ...base, dueDays: 90 }], [], fac, "2026-10-05")
    expect(later.at(-1)?.status).toBe("upcoming")
  })

  it("skips inactive obligations and repaid facilities, and keeps the last four periods", () => {
    expect(obligationItems([{ ...base, active: false }], [], fac, "2026-12-23")).toEqual([])
    expect(obligationItems([base], [], [{ id: "f1", status: "repaid" }], "2026-12-23")).toEqual([])
    const monthly = obligationItems([{ ...base, frequency: "monthly", firstPeriodEnd: "2026-01-31", dueDays: 30 }], [], fac, "2026-12-23")
    expect(monthly.map((i) => i.periodEnd)).toEqual(["2026-08-31", "2026-09-30", "2026-10-31", "2026-11-30"])
  })
})
