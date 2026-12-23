// "What needs attention": a short, ranked list built by fixed rules from the
// test results, so it says the same thing every time for the same figures.

import { METRICS } from "@/lib/covenants/metrics"
import { covenantTitle, daysBetween, fmtDate, fmtPct } from "@/lib/covenants/format"
import { unreviewedWarnings, type WorkspaceData } from "@/lib/data"
import type { Deadline } from "@/lib/covenants/deadlines"
import type { ObligationItem } from "@/lib/covenants/obligations"

export type BriefingItem = {
  severity: "critical" | "warning" | "info"
  title: string
  body: string
  href: string
  action: string
  /** The date the item is about, for ordering items of the same severity: soonest first. */
  when?: string
}

export function buildBriefing(data: WorkspaceData, deadlines: Deadline[] = [], obligations: ObligationItem[] = [], securityEventsToday = 0): BriefingItem[] {
  const out: BriefingItem[] = []
  const lender = data.ctx.perspective === "lender"
  const borrowerOf = (facilityId: string) => {
    const f = data.facilities.find((x) => x.id === facilityId)
    return f ? data.borrowers.find((b) => b.id === f.borrowerId)?.name ?? null : null
  }
  for (const d of deadlines) {
    if (d.status !== "overdue" && d.status !== "due_soon") continue
    const whose = lender && borrowerOf(d.facilityId) ? `${borrowerOf(d.facilityId)}, ${d.facilityName}` : d.facilityName
    out.push({
      severity: d.status === "overdue" ? "critical" : "warning",
      title: d.status === "overdue" ? `Compliance certificate for ${fmtDate(d.testDate)} is overdue` : `Compliance certificate for ${fmtDate(d.testDate)} is due in ${d.daysLeft} day${d.daysLeft === 1 ? "" : "s"}`,
      when: d.dueDate,
      body: `${whose}. ${d.status === "overdue" ? `It was due on ${fmtDate(d.dueDate)}, ${-d.daysLeft} day${d.daysLeft === -1 ? "" : "s"} ago, and no approved certificate is recorded.` : `Due on ${fmtDate(d.dueDate)}. Prepare and approve it before then.`}`,
      href: `/certificates?facility=${d.facilityId}`,
      action: "Open certificates",
    })
  }
  if (securityEventsToday > 0) {
    out.push({
      severity: "warning",
      title: `${securityEventsToday} security event${securityEventsToday === 1 ? "" : "s"} in the last 24 hours`,
      body: "Limits were reached on sign-in, sign-up, emailed links, imports or share links. Shown to platform admins only.",
      href: "/admin#security",
      action: "Open security events",
    })
  }
  for (const o of obligations) {
    if (o.status !== "overdue" && o.status !== "due_soon") continue
    const fname = data.facilities.find((f) => f.id === o.facilityId)?.name ?? "Facility"
    const whose = lender && borrowerOf(o.facilityId) ? `${borrowerOf(o.facilityId)}, ${fname}` : fname
    out.push({
      severity: o.status === "overdue" ? "critical" : "warning",
      title: o.status === "overdue" ? `${o.label} for ${fmtDate(o.periodEnd)} is overdue` : `${o.label} for ${fmtDate(o.periodEnd)} is due in ${o.daysLeft} day${o.daysLeft === 1 ? "" : "s"}`,
      when: o.dueDate,
      body: `${whose}. ${o.status === "overdue" ? `The agreement sets ${fmtDate(o.dueDate)}, ${-o.daysLeft} day${o.daysLeft === -1 ? "" : "s"} ago, and no delivery is recorded.` : `Due on ${fmtDate(o.dueDate)}.`}`,
      href: `/facilities/${o.facilityId}#reporting`,
      action: "Open reporting",
    })
  }
  const who = (v: WorkspaceData["views"][number]) => (lender ? `${v.borrower.name}, ${v.facility.name}` : v.facility.name)

  for (const v of data.views) {
    const c = v.current
    if (!c) continue
    const name = covenantTitle(v.covenant)
    if (c.status === "breach") {
      const cure = v.covenant.equityCureAllowed ? " The facility allows equity cures." : ""
      out.push({
        severity: "critical",
        title: `${name} breached at ${fmtDate(c.testDate)}`,
        when: c.testDate,
        body: `${who(v)}. ${c.notes[0] ?? "The result is outside the threshold."}${cure} ${lender ? "Record a waiver, cure or reset once agreed with the borrower." : "Record a waiver, cure or reset once agreed with the lender."}`,
        href: `/facilities/${v.facility.id}#${v.covenant.id}`,
        action: "Open covenant",
      })
    } else if (c.status === "not_available") {
      out.push({
        severity: "warning",
        title: `${name} can't be tested for ${fmtDate(c.testDate)}`,
        when: c.testDate,
        body: `${who(v)}. ${c.notes[0] ?? "Figures are missing."}`,
        href: "/financials",
        action: "Add figures",
      })
    } else if (c.status === "watch") {
      out.push({
        severity: "warning",
        title: `${name} is close to its limit`,
        when: c.testDate,
        body: `${who(v)}. Headroom ${fmtPct(c.headroomPct)} at ${fmtDate(c.testDate)}${c.cushion ? `; ${c.cushion.label.toLowerCase()} ${fmtPct(c.cushion.pctOfBase)} before a breach` : ""}.`,
        href: `/facilities/${v.facility.id}#${v.covenant.id}`,
        action: "Open covenant",
      })
    }
    if (v.projected) {
      out.push({
        severity: v.projected.status === "breach" ? "critical" : "warning",
        title: `${name} projected to ${v.projected.status === "breach" ? "breach" : "fall into watch"} at ${fmtDate(v.projected.testDate)}`,
        when: v.projected.testDate,
        body: `${who(v)}. Based on the projections entered. ${v.projected.status === "breach" ? (lender ? "Time to talk to the borrower about a cure, a waiver or a reset." : "Time to plan a conversation with the lender, a cure or a reset.") : "Headroom narrows to " + fmtPct(v.projected.headroomPct) + "."}`,
        href: `/facilities/${v.facility.id}#${v.covenant.id}`,
        action: "See projection",
      })
    }
  }

  // Tests coming up soon with no figures yet.
  const soon = data.views.filter((v) => v.next.date && daysBetween(data.today, v.next.date) <= 45 && daysBetween(data.today, v.next.date) >= 0)
  if (soon.length) {
    const first = soon.sort((a, b) => a.next.date.localeCompare(b.next.date))[0]
    out.push({
      severity: "info",
      title: `${soon.length} test${soon.length === 1 ? "" : "s"} due in the next 45 days`,
      body: `First: ${covenantTitle(first.covenant)} (${first.facility.name}) on ${fmtDate(first.next.date)}, ${daysBetween(data.today, first.next.date)} days away. Certificates are usually due 45 to 90 days after the test date.`,
      href: "/tests",
      action: "Open calendar",
    })
  }

  const flagged = unreviewedWarnings(data)
  if (flagged.length) {
    const n = flagged.reduce((s, x) => s + x.issues.length, 0)
    out.push({
      severity: "warning",
      title: `${n} input check${n === 1 ? "" : "s"} waiting for review`,
      body: `Across ${flagged.length} period${flagged.length === 1 ? "" : "s"}. Certificates using these periods can't be approved until each is reviewed.`,
      href: "/financials",
      action: "Review inputs",
    })
  }

  const rank = { critical: 0, warning: 1, info: 2 }
  // Same severity: the soonest date first, items without a date after them.
  return out.sort((a, b) => rank[a.severity] - rank[b.severity] || (a.when ?? "9999").localeCompare(b.when ?? "9999")).slice(0, 8)
}

export function metricKindOf(metric: keyof typeof METRICS) {
  return METRICS[metric].kind
}
