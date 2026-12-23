import type { Metadata } from "next"
import { getDisplayCurrency } from "@/lib/display-currency"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PageHeader } from "@/components/shared/page-header"
import { StatusBadge } from "@/components/covenants/status-badge"
import { getWorkspaceData } from "@/lib/data"
import { STATUS_LABEL } from "@/lib/covenants/engine"
import { covenantTitle, daysBetween, fmtDate, fmtMetric, fmtPct } from "@/lib/covenants/format"
import type { TestStatus } from "@/lib/covenants/types"
import { makeMoneyFormatters } from "@/lib/format-prefs"
import { cn } from "@/lib/utils"
import { loadDeadlines } from "@/lib/deadlines-data"
import { loadObligationItems } from "@/lib/obligations-data"

type DueRow = { key: string; what: string; facility: string; period: string; due: string; daysLeft: number; href: string }

export const metadata: Metadata = { title: "Test calendar" }

const FILTERS: { id: string; label: string; match: (s: TestStatus, projected: boolean) => boolean }[] = [
  { id: "all", label: "All", match: () => true },
  { id: "breach", label: "Breaches", match: (s) => s === "breach" },
  { id: "watch", label: "Watch", match: (s) => s === "watch" },
  { id: "data", label: "Data needed", match: (s) => s === "not_available" },
  { id: "projected", label: "Projected", match: (_s, p) => p },
  { id: "upcoming", label: "Upcoming", match: (s) => s === "upcoming" },
]

export default async function TestsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const [{ status }, data] = await Promise.all([searchParams, getWorkspaceData()])
  if (!data) redirect("/pending")
  const money = makeMoneyFormatters({ units: data.ctx.displayUnits, ...(await getDisplayCurrency()) })
  const lender = data.ctx.perspective === "lender"
  const filter = FILTERS.find((f) => f.id === status) ?? FILTERS[0]

  const rows = data.views
    .flatMap((v) => v.results.map((r) => ({ v, r })))
    .filter(({ r }) => filter.match(r.status, r.projected))
    // Upcoming dates first, soonest at the top; then past dates, latest first.
    .sort((a, b) => {
      const af = a.r.testDate >= data.today, bf = b.r.testDate >= data.today
      if (af !== bf) return af ? -1 : 1
      const byDate = af ? a.r.testDate.localeCompare(b.r.testDate) : b.r.testDate.localeCompare(a.r.testDate)
      return byDate || a.v.facility.name.localeCompare(b.v.facility.name) || covenantTitle(a.v.covenant).localeCompare(covenantTitle(b.v.covenant))
    })

  const byDate = new Map<string, typeof rows>()
  for (const row of rows) byDate.set(row.r.testDate, [...(byDate.get(row.r.testDate) ?? []), row])
  const [deadlines, obligations] = await Promise.all([loadDeadlines(data), loadObligationItems(data)])
  const open = (st: string) => st === "overdue" || st === "due_soon" || st === "upcoming"
  const facName = (id: string) => data.facilities.find((f) => f.id === id)?.name ?? "Facility"
  const dueRows: DueRow[] = [
    ...deadlines.filter((d) => open(d.status)).map((d) => ({ key: `c-${d.facilityId}-${d.testDate}`, what: "Compliance certificate", facility: d.facilityName, period: d.testDate, due: d.dueDate, daysLeft: d.daysLeft, href: `/certificates?facility=${d.facilityId}` })),
    ...obligations.filter((o) => open(o.status)).map((o) => ({ key: `o-${o.obligationId}-${o.periodEnd}`, what: o.label, facility: facName(o.facilityId), period: o.periodEnd, due: o.dueDate, daysLeft: o.daysLeft, href: `/facilities/${o.facilityId}#reporting` })),
  ].sort((a, b) => a.due.localeCompare(b.due))
  const counts = Object.fromEntries(FILTERS.map((f) => [f.id, data.views.flatMap((v) => v.results).filter((r) => f.match(r.status, r.projected)).length]))

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader title="Test calendar" description="Every test date from the first test to twelve months ahead, with the result where the figures exist. Future dates use projections where you have entered them." isDemo={data.hasSample} />
      {dueRows.length > 0 && (
        <Card className="py-0" data-reporting-due>
          <CardHeader className="pt-6">
            <CardTitle className="text-sm">Reporting due to the lender</CardTitle>
            <CardDescription>Certificates not yet approved and reporting items not yet delivered, soonest due first. Due dates come from each facility&apos;s certificate term and reporting obligations.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0 pb-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Item</TableHead>
                  <TableHead>Facility</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead>Due</TableHead>
                  <TableHead className="pr-6 text-right">Days</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dueRows.map((r) => (
                  <TableRow key={r.key}>
                    <TableCell className="pl-6"><Link href={r.href} className="hover:underline">{r.what}</Link></TableCell>
                    <TableCell>{r.facility}</TableCell>
                    <TableCell className="tabular-nums">{fmtDate(r.period)}</TableCell>
                    <TableCell className="tabular-nums">{fmtDate(r.due)}</TableCell>
                    <TableCell className={cn("pr-6 text-right tabular-nums", r.daysLeft < 0 ? "text-negative" : r.daysLeft <= 14 ? "text-warning" : "text-muted-foreground")}>
                      {r.daysLeft < 0 ? `${-r.daysLeft} late` : r.daysLeft === 0 ? "today" : `${r.daysLeft} left`}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      <nav aria-label="Filter" className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <Link key={f.id} href={f.id === "all" ? "/tests" : `/tests?status=${f.id}`} className={cn("rounded-full border px-3 py-1 text-sm", f.id === filter.id ? "border-primary bg-primary/10 font-medium" : "text-muted-foreground hover:bg-muted")}>
            {f.label} <span className="tabular-nums text-muted-foreground">{counts[f.id]}</span>
          </Link>
        ))}
      </nav>
      {byDate.size === 0 ? (
        <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No tests match this filter.</CardContent></Card>
      ) : (
        [...byDate.entries()].map(([date, list], i, all) => {
          const days = daysBetween(data.today, date)
          const firstPast = days < 0 && (i === 0 || daysBetween(data.today, all[i - 1][0]) >= 0)
          return (
            <section key={date} className="flex flex-col gap-2">
            {i === 0 && days >= 0 && <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Upcoming</h2>}
            {firstPast && <h2 className={cn("text-xs font-medium uppercase tracking-wide text-muted-foreground", i > 0 && "mt-3")}>Past tests</h2>}
            <Card className="py-0">
              <CardHeader className="pt-4">
                <CardTitle className="text-sm tabular-nums">{fmtDate(date)}</CardTitle>
                <CardDescription>{days === 0 ? "Today" : days > 0 ? `In ${days} days` : `${-days} days ago`}</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <Table className="min-w-[860px] table-fixed">
                  <TableHeader>
                    <TableRow>
                      {lender && <TableHead className="w-[18%] pl-6">Borrower</TableHead>}
                      <TableHead className={cn(lender ? "w-[16%]" : "w-[22%] pl-6")}>Facility</TableHead>
                      <TableHead>Covenant</TableHead>
                      <TableHead className="w-[10%] text-right">Threshold</TableHead>
                      <TableHead className="w-[10%] text-right">Result</TableHead>
                      <TableHead className="w-[10%] text-right">Headroom</TableHead>
                      <TableHead className="w-[260px] pr-6">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {list.map(({ v, r }) => (
                      <TableRow key={v.covenant.id}>
                        {lender && <TableCell className="truncate pl-6" title={v.borrower.name}>{v.borrower.name}</TableCell>}
                        <TableCell className={cn("truncate", !lender && "pl-6")} title={v.facility.name}>{v.facility.name}</TableCell>
                        <TableCell className="whitespace-normal">
                          <Link className="hover:underline" href={`/facilities/${v.facility.id}#${v.covenant.id}`}>{covenantTitle(v.covenant)}</Link>
                          {r.notes[0] && r.status !== "pass" && <span className="block truncate text-xs text-muted-foreground" title={r.notes.join(" ")}>{r.notes[0]}</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{fmtMetric(v.covenant.metric, r.threshold, money.fmtCurrencyCompact)}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtMetric(v.covenant.metric, r.value, money.fmtCurrencyCompact)}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtPct(r.headroomPct)}</TableCell>
                        <TableCell className="pr-6"><StatusBadge status={r.status} projected={r.projected} provisional={r.provisional} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
            </section>
          )
        })
      )}
      <p className="text-xs text-muted-foreground">Statuses: {Object.values(STATUS_LABEL).join(", ")}. See Definitions and help for what each means.</p>
    </div>
  )
}
