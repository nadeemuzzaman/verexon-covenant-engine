// Labels and starting presets for information undertakings. Safe in the
// browser; the schedule logic (obligations.ts) runs on the server only.

import type { ObligationFrequency, ObligationStatus } from "./obligations"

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
