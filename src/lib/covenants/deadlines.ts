/**
 * Reporting deadlines (feature P14, deadlines): when each compliance
 * certificate is due to the lender, from the facility's "days after the test
 * date" term, and whether it has been approved or sent. Pure functions:
 * tested in deadlines.test.ts.
 */

// Server only (anti-cloning, audit CFO-06).
import "server-only"
import { testDates } from "./engine"

export type DeadlineStatus = "sent" | "approved" | "overdue" | "due_soon" | "upcoming"

export type DeadlineFacility = { id: string; name: string; status: "active" | "repaid" | "in_default"; certDueDays: number | null }
export type DeadlineCovenant = {
  facilityId: string
  active: boolean
  firstTestDate: string
  frequency: "monthly" | "quarterly" | "semi_annual" | "annual"
  /** Changes of testing frequency (COV-40). */
  frequencyChanges?: { from: string; frequency: "monthly" | "quarterly" | "semi_annual" | "annual" }[]
}
export type DeadlineCertificate = { facilityId: string; testDate: string; status: "draft" | "reviewed" | "approved" | "withdrawn"; kind: "compliance" | "forecast"; submittedAt: string | null }

export type Deadline = { facilityId: string; facilityName: string; testDate: string; dueDate: string; status: DeadlineStatus; daysLeft: number }

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

/** Within this many days of the due date a certificate not yet approved is "due soon". */
export const DUE_SOON_DAYS = 14
/** How many past test dates per facility are tracked, newest first. */
export const LOOKBACK_TESTS = 4

export function certificateDeadlines(
  facilities: DeadlineFacility[],
  covenants: DeadlineCovenant[],
  certificates: DeadlineCertificate[],
  today: string,
): Deadline[] {
  const out: Deadline[] = []
  for (const f of facilities) {
    if (f.status === "repaid" || !f.certDueDays || f.certDueDays <= 0) continue
    const dates = new Set<string>()
    for (const c of covenants) {
      if (c.facilityId !== f.id || !c.active) continue
      for (const d of testDates(c, today)) if (d <= today) dates.add(d)
    }
    const recent = [...dates].sort().slice(-LOOKBACK_TESTS)
    for (const testDate of recent) {
      const dueDate = addDays(testDate, f.certDueDays)
      const certs = certificates.filter((c) => c.facilityId === f.id && c.testDate === testDate && c.kind === "compliance" && c.status === "approved")
      const daysLeft = days(today, dueDate)
      const status: DeadlineStatus = certs.some((c) => c.submittedAt)
        ? "sent"
        : certs.length
          ? "approved"
          : daysLeft < 0
            ? "overdue"
            : daysLeft <= DUE_SOON_DAYS
              ? "due_soon"
              : "upcoming"
      out.push({ facilityId: f.id, facilityName: f.name, testDate, dueDate, status, daysLeft })
    }
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate))
}

export const DEADLINE_LABEL: Record<DeadlineStatus, string> = {
  sent: "Sent to lender",
  approved: "Approved",
  overdue: "Overdue",
  due_soon: "Due soon",
  upcoming: "Upcoming",
}
