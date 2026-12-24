import type { Metadata } from "next"
import { loadDeadlines } from "@/lib/deadlines-data"
import { loadObligationItems } from "@/lib/obligations-data"
import { lastDay, loadSecurityEvents } from "@/lib/security-events"
import { getDisplayCurrency } from "@/lib/display-currency"
import Link from "next/link"
import { AlertOctagonIcon, AlertTriangleIcon, ArrowRightIcon, InfoIcon, LandmarkIcon, TableIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { buttonVariants } from "@/components/ui/button"
import { PageHeader } from "@/components/shared/page-header"
import { KpiTile } from "@/components/shared/kpi-tile"
import { StatusBadge } from "@/components/covenants/status-badge"
import { ExposureChart, HeadroomChart, MaturityChart, type ExposureDatum, type HeadroomDatum } from "@/components/covenants/charts"
import { maturityTitle, maturityWall } from "@/lib/covenants/maturity"
import { buildWatchlist, ratingLabel } from "@/lib/covenants/watchlist"
import { exposureTitle, headroomTitle } from "@/lib/covenants/chart-titles"
import { ClearSampleButton, LoadSampleButton } from "@/components/covenants/sample-controls"
import { getWorkspaceData, unreviewedWarnings, worstFirst } from "@/lib/data"
import { buildBriefing } from "@/lib/briefing"
import { covenantTitle, daysBetween, fmtDate, fmtMetric, fmtPct, thresholdText } from "@/lib/covenants/format"
import { STATUS_RANK } from "@/lib/covenants/engine"
import { makeMoneyFormatters } from "@/lib/format-prefs"
import { effectiveWatchBuffer } from "@/lib/workspace"
import { redirect } from "next/navigation"
import { after } from "next/server"
import { publishCovenantStatus } from "@/lib/suite-status"

export const metadata: Metadata = { title: "Overview" }

const ICON = {
  critical: <AlertOctagonIcon className="size-4 text-negative" />,
  warning: <AlertTriangleIcon className="size-4 text-warning" />,
  info: <InfoIcon className="size-4 text-chart-1" />,
}

export default async function DashboardPage() {
  const data = await getWorkspaceData()
  if (!data) redirect("/pending")
  const { ctx } = data
  const money = makeMoneyFormatters({ units: ctx.displayUnits, ...(await getDisplayCurrency()) })
  const lender = ctx.perspective === "lender"

  if (data.loadError) {
    return (
      <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
        <PageHeader title="Overview" description="Covenant monitoring" />
        <Card><CardContent className="py-8 text-sm text-negative">The covenant tables couldn&apos;t be read: {data.loadError}. The database may still be being set up.</CardContent></Card>
      </div>
    )
  }

  if (data.facilities.length === 0) {
    return (
      <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
        <PageHeader
          title={lender ? "Portfolio overview" : "Overview"}
          description={lender ? "Every borrower's covenants, tested on each date, with early warning from their projections." : "Every covenant in your facilities, tested on each date, with early warning from your projections."}
        />
        <Card>
          <CardHeader>
            <CardTitle className="font-heading text-xl">Start in two minutes</CardTitle>
            <CardDescription>See the finished product on a sample portfolio first, or set up your own facility now. Sample data is clearly marked and removed in one click.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-3">
            <div className="space-y-3 rounded-lg border p-4">
              <p className="text-sm font-medium">Explore with sample data</p>
              <p className="text-sm text-muted-foreground">{lender ? "Three borrowers with term loans, venture debt and a revolver, including a projected breach." : "A term loan with four covenants, a step-down and a projected breach."}</p>
              <LoadSampleButton />
            </div>
            <div className="space-y-3 rounded-lg border p-4">
              <p className="text-sm font-medium">Set up your {lender ? "first borrower" : "facility"}</p>
              <p className="text-sm text-muted-foreground">Add the loan, then its covenants from the library with your agreement&apos;s thresholds and test dates.</p>
              <Link href={lender ? "/borrowers" : "/facilities/new"} className={buttonVariants({ variant: "outline" })}>
                <LandmarkIcon className="size-4" /> {lender ? "Add a borrower" : "Add a facility"}
              </Link>
            </div>
            <div className="space-y-3 rounded-lg border p-4">
              <p className="text-sm font-medium">Bring in the figures</p>
              <p className="text-sm text-muted-foreground">Upload the inputs template, or import statements already in CFO Suite.</p>
              <Link href="/financials" className={buttonVariants({ variant: "outline" })}>
                <TableIcon className="size-4" /> Financial inputs
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  const active = data.views.filter((v) => v.covenant.active && v.facility.status !== "repaid")
  const tested = active.filter((v) => v.current)
  const breaches = tested.filter((v) => v.current?.status === "breach")
  const watch = tested.filter((v) => v.current?.status === "watch")
  const missing = tested.filter((v) => v.current?.status === "not_available")
  const projected = active.filter((v) => v.projected)
  const nextDates = active.map((v) => v.next.date).filter(Boolean).sort()
  const nextTest = nextDates[0]
  const flagged = unreviewedWarnings(data)
  const briefing = buildBriefing(data, await loadDeadlines(data), await loadObligationItems(data), data.ctx.profile.isPlatformAdmin ? lastDay((await loadSecurityEvents(1)).events).length : 0)
  const buffer = effectiveWatchBuffer(ctx) / 100
  // Suite home summary (merge stage 3): runs alongside the page, never blocks or fails it.
  after(publishCovenantStatus(data))

  const headroom: HeadroomDatum[] = tested
    .filter((v) => v.current && v.current.headroomPct !== null)
    .map((v) => ({
      name: lender ? `${v.borrower.name.replace(/ \(sample\)$/, "")}: ${covenantTitle(v.covenant)}` : `${covenantTitle(v.covenant)} (${v.facility.name})`,
      headroom: v.current!.headroomPct as number,
      status: v.current!.status,
      detail: `${fmtMetric(v.covenant.metric, v.current!.value, money.fmtCurrencyCompact)} vs ${thresholdText(v.covenant.metric, v.current!.threshold, money.fmtCurrencyCompact)} at ${fmtDate(v.current!.testDate)}`,
    }))

  const wall = maturityWall(data.facilities, data.today)
  const watchlist = lender
    ? buildWatchlist(
        data.borrowers.map((b) => {
          const bv = active.filter((v) => v.borrower.id === b.id)
          return {
            borrowerId: b.id,
            name: b.name.replace(/ \(sample\)$/, ""),
            onWatchlist: b.onWatchlist,
            riskRating: b.riskRating,
            current: bv.map((v) => v.current?.status ?? "not_available"),
            projectedBreach: bv.some((v) => v.results.some((r) => r.testDate > data.today && r.status === "breach")),
          }
        }),
      )
    : []
  const watchReasonOf = new Map(data.borrowers.map((b) => [b.id, b.watchReason]))
  const nearYear = String(Number(data.today.slice(0, 4)) + 2)
  const exposure: ExposureDatum[] = lender
    ? data.borrowers
        .map((b) => {
          const facs = data.facilities.filter((f) => f.borrowerId === b.id && f.status !== "repaid")
          const row: ExposureDatum = { name: b.name.replace(/ \(sample\)$/, ""), compliant: 0, watch: 0, breach: 0, unknown: 0 }
          for (const f of facs) {
            const out = f.outstanding ?? 0
            const statuses = active.filter((v) => v.facility.id === f.id).map((v) => v.current?.status ?? "not_available")
            const worst = statuses.sort((a, c) => STATUS_RANK[a] - STATUS_RANK[c])[0]
            if (worst === "breach") row.breach += out
            else if (worst === "watch") row.watch += out
            else if (worst === "not_available" || worst === undefined) row.unknown += out
            else row.compliant += out
          }
          return row
        })
        .filter((r) => r.compliant + r.watch + r.breach + r.unknown > 0)
    : []
  const totalOutstanding = data.facilities.filter((f) => f.status !== "repaid").reduce((s, f) => s + (f.outstanding ?? 0), 0)
  const atRisk = exposure.reduce((s, r) => s + r.breach + r.watch, 0)

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader
        title={lender ? "Portfolio overview" : "Overview"}
        description={`Latest result of every covenant, what needs attention, and early warning from projections. As at ${fmtDate(data.today)}.`}
        isDemo={data.hasSample}
        actions={data.hasSample ? <ClearSampleButton /> : undefined}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {lender ? (
          <>
            <KpiTile label="Borrowers" value={String(data.borrowers.length)} footnote={`${data.facilities.length} ${data.facilities.length === 1 ? "facility" : "facilities"}`} href="/borrowers" />
            <KpiTile label="Outstanding" value={money.fmtCurrencyCompact(totalOutstanding)} footnote={`${fmtPct(totalOutstanding ? atRisk / totalOutstanding : null)} on watch or in breach`} tone={atRisk > 0 ? "warning" : "default"} />
          </>
        ) : (
          <KpiTile label="Covenants tested" value={String(tested.length)} footnote={`${active.length} active across ${data.facilities.length} facilit${data.facilities.length === 1 ? "y" : "ies"}`} href="/facilities" />
        )}
        <KpiTile label="In breach" value={String(breaches.length)} tone={breaches.length ? "critical" : "positive"} footnote={breaches.length ? "At the latest test date" : "None at the latest test"} href="/tests" />
        <KpiTile label="On watch" value={String(watch.length)} tone={watch.length ? "warning" : "default"} footnote={`Headroom under ${Math.round(buffer * 100)}%`} href="/tests" />
        {!lender && <KpiTile label="Projected concerns" value={String(projected.length)} tone={projected.length ? "warning" : "default"} footnote="From projections entered" href="/tests" />}
        <KpiTile
          label="Next test"
          value={nextTest ? fmtDate(nextTest) : "None"}
          footnote={nextTest ? `${daysBetween(data.today, nextTest)} days away${missing.length ? `; ${missing.length} past test${missing.length === 1 ? "" : "s"} need figures` : ""}` : undefined}
          href="/tests"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="text-sm">What needs attention</CardTitle>
            <CardDescription>Ranked by urgency, from the latest results and projections.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1 p-0 pb-2">
            {briefing.length === 0 ? (
              <p className="px-6 pb-4 text-sm text-muted-foreground">Nothing needs attention. Every covenant tested is compliant with headroom above the watch buffer, and no inputs are waiting for review.</p>
            ) : (
              briefing.map((b, i) => (
                <Link key={i} href={b.href} className="group flex gap-3 px-6 py-2.5 hover:shadow-[inset_2px_0_0_var(--gold)]">
                  <span className="mt-0.5">{ICON[b.severity]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{b.title}</span>
                    <span className="block text-xs leading-relaxed text-muted-foreground">{b.body}</span>
                  </span>
                  <ArrowRightIcon className="mt-1 size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </Link>
              ))
            )}
          </CardContent>
        </Card>
        <Card className="xl:col-span-3">
          <CardHeader>
            <CardTitle className="text-sm">{lender ? exposureTitle(exposure, money.fmtCurrencyCompact) : headroomTitle(headroom, buffer)}</CardTitle>
            <CardDescription>
              {lender
                ? `${money.unitLabel}, split by each facility's worst covenant status at its latest test.`
                : `Distance from each threshold as a share of it, tightest first. The dashed line is the ${Math.round(buffer * 100)}% watch buffer.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {lender ? <ExposureChart data={exposure} /> : headroom.length ? <HeadroomChart data={headroom} buffer={buffer} /> : <p className="text-sm text-muted-foreground">No covenant has a result yet. Add the figures for the latest test date.</p>}
          </CardContent>
        </Card>
      </div>

      {lender && data.borrowers.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">
              {watchlist.length === 0
                ? "No borrower is on the watchlist or shows covenant stress"
                : `${watchlist.filter((w) => w.onWatchlist).length} on the watchlist; ${watchlist.filter((w) => w.suggested).length} more suggested by covenant results`}
            </CardTitle>
            <CardDescription>Suggestions come from breaches, projected breaches and grades of 4 or 5. Rate a borrower or add it to the watchlist on the Borrowers page.</CardDescription>
          </CardHeader>
          {watchlist.length > 0 && (
            <CardContent className="overflow-x-auto p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Borrower</TableHead>
                    <TableHead>Risk rating</TableHead>
                    <TableHead>Why</TableHead>
                    <TableHead className="pr-6">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {watchlist.map((w) => (
                    <TableRow key={w.borrowerId}>
                      <TableCell className="pl-6 font-medium">{w.name}</TableCell>
                      <TableCell>{ratingLabel(w.riskRating)}</TableCell>
                      <TableCell className="whitespace-normal text-muted-foreground">
                        {[watchReasonOf.get(w.borrowerId), ...w.reasons].filter(Boolean).join("; ") || "On the watchlist"}
                      </TableCell>
                      <TableCell className="pr-6">
                        {w.onWatchlist ? <span className="text-warning">On the watchlist</span> : <Link href="/borrowers" className="underline underline-offset-2">Suggested: review</Link>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          )}
        </Card>
      )}

      {lender && wall.total > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{maturityTitle(wall, money.fmtCurrencyCompact)}</CardTitle>
            <CardDescription>
              {wall.pik > 0 ? "Amount due" : "Outstanding"} by the year each facility matures, {money.unitLabel}. Amber bars fall within the next 24 months.
              {wall.pik > 0 && ` Includes ${money.fmtCurrencyCompact(wall.pik)} of payment-in-kind interest expected to be added by maturity.`}
              {wall.undated > 0 && ` ${money.fmtCurrencyCompact(wall.undated)} has no maturity date; add it on the facility.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MaturityChart data={wall.buckets} nearYear={nearYear} />
          </CardContent>
        </Card>
      )}

      {lender && headroom.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{headroomTitle(headroom, buffer)}</CardTitle>
            <CardDescription>Headroom at each covenant&apos;s latest test, tightest first.</CardDescription>
          </CardHeader>
          <CardContent>
            <HeadroomChart data={headroom} buffer={buffer} />
          </CardContent>
        </Card>
      )}

      <Card className="py-0">
        <CardHeader className="pt-5">
          <CardTitle className="text-sm">Compliance summary</CardTitle>
          <CardDescription>Worst first. Open a facility for the calculation behind each result.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                {lender && <TableHead className="pl-6">Borrower</TableHead>}
                <TableHead className={lender ? "" : "pl-6"}>Facility</TableHead>
                <TableHead>Covenant</TableHead>
                <TableHead className="text-right">Threshold</TableHead>
                <TableHead className="text-right">Result</TableHead>
                <TableHead className="text-right">Headroom</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Tested</TableHead>
                <TableHead className="pr-6">Next test</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...active].sort(worstFirst).map((v) => (
                <TableRow key={v.covenant.id}>
                  {lender && <TableCell className="pl-6 font-medium">{v.borrower.name}</TableCell>}
                  <TableCell className={lender ? "" : "pl-6 font-medium"}>
                    <Link href={`/facilities/${v.facility.id}`} className="hover:underline">{v.facility.name}</Link>
                  </TableCell>
                  <TableCell>
                    <Link href={`/facilities/${v.facility.id}#${v.covenant.id}`} className="hover:underline">{covenantTitle(v.covenant)}</Link>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{v.current ? thresholdText(v.covenant.metric, v.current.threshold, money.fmtCurrencyCompact) : thresholdText(v.covenant.metric, v.covenant.threshold, money.fmtCurrencyCompact)}</TableCell>
                  <TableCell className="text-right tabular-nums">{v.current ? fmtMetric(v.covenant.metric, v.current.value, money.fmtCurrencyCompact) : "Not tested"}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtPct(v.current?.headroomPct ?? null)}</TableCell>
                  <TableCell>{v.current ? <StatusBadge status={v.current.status} projected={v.current.projected} provisional={v.current.provisional} /> : <span className="text-xs text-muted-foreground">First test {fmtDate(v.covenant.firstTestDate)}</span>}</TableCell>
                  <TableCell className="tabular-nums text-muted-foreground">{v.current ? fmtDate(v.current.testDate) : ""}</TableCell>
                  <TableCell className="pr-6">
                    <span className="tabular-nums">{fmtDate(v.next.date)}</span>
                    {v.next.result && v.next.result.status !== "upcoming" && (
                      <span className="ml-2"><StatusBadge status={v.next.result.status} projected={v.next.result.projected} provisional={v.next.result.provisional} /></span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {flagged.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {flagged.length} input period{flagged.length === 1 ? " has" : "s have"} checks waiting for review. <Link href="/financials" className="font-medium text-foreground hover:underline">Review inputs</Link>
        </p>
      )}
    </div>
  )
}
