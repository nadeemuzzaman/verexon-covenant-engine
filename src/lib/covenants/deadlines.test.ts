import { describe, expect, it } from "vitest"
import { certificateDeadlines } from "./deadlines"

const fac = { id: "f1", name: "Term loan", status: "active" as const, certDueDays: 45 }
const cov = { facilityId: "f1", active: true, firstTestDate: "2026-03-31", frequency: "quarterly" as const }

describe("certificate deadlines", () => {
  it("skips facilities without a due term", () => {
    expect(certificateDeadlines([{ ...fac, certDueDays: null }], [cov], [], "2026-12-23")).toEqual([])
  })
  it("tracks the last four test dates with due dates and status", () => {
    const d = certificateDeadlines([fac], [cov], [], "2026-12-23")
    expect(d.map((x) => x.testDate)).toEqual(["2026-03-31", "2026-06-30", "2026-09-30"])
    const sept = d.find((x) => x.testDate === "2026-09-30")!
    expect(sept.dueDate).toBe("2026-11-14")
    expect(sept.status).toBe("overdue")
  })
  it("marks due soon and upcoming", () => {
    const d = certificateDeadlines([fac], [cov], [], "2026-11-05")
    expect(d.find((x) => x.testDate === "2026-09-30")!.status).toBe("due_soon")
    const early = certificateDeadlines([fac], [cov], [], "2026-10-05")
    expect(early.find((x) => x.testDate === "2026-09-30")!.status).toBe("upcoming")
  })
  it("counts an approved or sent compliance certificate, not a draft or forecast", () => {
    const certs = [
      { facilityId: "f1", testDate: "2026-09-30", status: "approved" as const, kind: "compliance" as const, submittedAt: null },
      { facilityId: "f1", testDate: "2026-06-30", status: "approved" as const, kind: "compliance" as const, submittedAt: "2026-08-01T00:00:00Z" },
      { facilityId: "f1", testDate: "2026-03-31", status: "draft" as const, kind: "compliance" as const, submittedAt: null },
    ]
    const d = certificateDeadlines([fac], [cov], certs, "2026-12-23")
    expect(Object.fromEntries(d.map((x) => [x.testDate, x.status]))).toEqual({ "2026-03-31": "overdue", "2026-06-30": "sent", "2026-09-30": "approved" })
  })
  it("ignores repaid facilities and inactive covenants", () => {
    expect(certificateDeadlines([{ ...fac, status: "repaid" }], [cov], [], "2026-12-23")).toEqual([])
    expect(certificateDeadlines([fac], [{ ...cov, active: false }], [], "2026-12-23")).toEqual([])
  })
})
