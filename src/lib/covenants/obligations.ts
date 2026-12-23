/**
 * Information undertakings (feature P14, borrower side): what the borrower
 * must deliver under each facility (annual accounts, management accounts,
 * budget and the like), when each period's item is due and whether it was
 * delivered on time. Pure functions: tested in obligations.test.ts.
 */

import { testDates } from "./engine"
import { DUE_SOON_DAYS } from "./deadlines"

export type ObligationFrequency = "monthly" | "quarterly" | "semi_annual" | "annual"

export type Obligation = {
  id: string
  facilityId: string
  label: string
  frequency: ObligationFrequency
  firstPeriodEnd: string
  dueDays: number
  clauseReference: string | null
  active: boolean
}

export type ObligationDelivery = { id: string; obligationId: string; periodEnd: string; deliveredOn: string; note: string | null }

export type ObligationStatus = "on_time" | "late" | "overdue" | "due_soon" | "upcoming"

export type ObligationItem = {
  obligationId: string
  facilityId: string
  label: string
  periodEnd: string
  dueDate: string
  status: ObligationStatus
  daysLeft: number
  delivery: ObligationDelivery | null
}

/** Past period ends tracked per obligation, newest last. */
export const LOOKBACK_PERIODS = 4

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

export function obligationItems(
  obligations: Obligation[],
  deliveries: ObligationDelivery[],
  facilities: { id: string; status: "active" | "repaid" | "in_default" }[],
  today: string,
): ObligationItem[] {
  const live = new Set(facilities.filter((f) => f.status !== "repaid").map((f) => f.id))
  const out: ObligationItem[] = []
  for (const o of obligations) {
    if (!o.active || !live.has(o.facilityId) || o.dueDays < 1) continue
    const ends = testDates({ firstTestDate: o.firstPeriodEnd, frequency: o.frequency }, today).filter((d) => d <= today).slice(-LOOKBACK_PERIODS)
    for (const periodEnd of ends) {
      const dueDate = addDays(periodEnd, o.dueDays)
      const delivery = deliveries.find((d) => d.obligationId === o.id && d.periodEnd === periodEnd) ?? null
      const daysLeft = days(today, dueDate)
      const status: ObligationStatus = delivery
        ? delivery.deliveredOn <= dueDate
          ? "on_time"
          : "late"
        : daysLeft < 0
          ? "overdue"
          : daysLeft <= DUE_SOON_DAYS
            ? "due_soon"
            : "upcoming"
      out.push({ obligationId: o.id, facilityId: o.facilityId, label: o.label, periodEnd, dueDate, status, daysLeft, delivery })
    }
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.label.localeCompare(b.label))
}

export const OBLIGATION_LABEL: Record<ObligationStatus, string> = {
  on_time: "Delivered on time",
  late: "Delivered late",
  overdue: "Overdue",
  due_soon: "Due soon",
  upcoming: "Upcoming",
}

/** Common information undertakings, offered as starting points in the form. */
export const OBLIGATION_PRESETS: { label: string; frequency: ObligationFrequency; dueDays: number }[] = [
  { label: "Audited annual financial statements", frequency: "annual", dueDays: 120 },
  { label: "Quarterly management accounts", frequency: "quarterly", dueDays: 45 },
  { label: "Monthly management accounts", frequency: "monthly", dueDays: 30 },
  { label: "Annual budget and business plan", frequency: "annual", dueDays: 30 },
]
