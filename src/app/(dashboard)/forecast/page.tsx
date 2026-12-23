import type { Metadata } from "next"
import { getDisplayCurrency } from "@/lib/display-currency"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { PageHeader } from "@/components/shared/page-header"
import { StatusBadge } from "@/components/covenants/status-badge"
import { ApplyForecastForm, DeleteScenarioButton, ForwardCertificateForm, ScenarioForm } from "@/components/covenants/forecast-forms"
import { selectCls } from "@/components/covenants/form-result"
import { getWorkspaceData } from "@/lib/data"
import { runCovenant } from "@/lib/covenants/engine"
import { PRESETS, type Drivers } from "@/lib/covenants/forecast"
import { covenantTitle, fmtDate, fmtMetric, fmtPct } from "@/lib/covenants/format"
import { monthIndex } from "@/lib/covenants/periods"
import { makeMoneyFormatters } from "@/lib/format-prefs"
import { effectiveWatchBuffer } from "@/lib/workspace"
import { runForecast, savedScenarios } from "@/lib/forecast-run"
import type { TestResult } from "@/lib/covenants/types"

export const metadata: Metadata = { title: "Forward headroom" }

const DRIVER_ROWS: { key: keyof Drivers; label: string; money?: boolean }[] = [
  { key: "revenueGrowthPct", label: "Revenue growth per quarter (%)" },
  { key: "ebitdaMarginPct", label: "EBITDA margin (%)" },
  { key: "capexPctRevenue", label: "Capex (% of revenue)" },
  { key: "cashTaxPctEbitda", label: "Cash taxes (% of EBITDA)" },
  { key: "interestRatePct", label: "Cash interest rate (% a year)" },
  { key: "pikRatePct", label: "PIK interest (% a year)" },
  { key: "principalPerQuarter", label: "Scheduled principal per quarter", money: true },
  { key: "leasePerQuarter", label: "Lease payments per quarter", money: true },
  { key: "quarters", label: "Quarters forecast" },
]

export default async function ForecastPage({ searchParams }: { searchParams: Promise<{ borrower?: string; facility?: string; scenario?: string }> }) {
  const sp = await searchParams
  const data = await getWorkspaceData()
  if (!data) redirect("/pending")
  const money = makeMoneyFormatters({ units: data.ctx.displayUnits, ...(await getDisplayCurrency()) })
  const borrowersWithFacilities = data.borrowers.filter((b) => data.facilities.some((f) => f.borrowerId === b.id && f.status !== "repaid"))
  const borrower = borrowersWithFacilities.find((b) => b.id === sp.borrower) ?? borrowersWithFacilities[0]

  if (!borrower) {
    return (
      <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
        <PageHeader title="Forward headroom" description="Where each covenant is heading on a forecast, before the test date arrives." />
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            Add a facility with covenants and at least twelve months of actual figures first. <Link href="/facilities" className="text-foreground underline underline-offset-2">Go to facilities</Link>
          </CardContent>
        </Card>
      </div>
    )
  }

  const facilities = data.facilities.filter((f) => f.borrowerId === borrower.id && f.status !== "repaid")
  const facility = facilities.find((f) => f.id === sp.facility) ?? facilities[0]
  const saved = await savedScenarios(borrower.id)
  const scenario = sp.scenario && (sp.scenario in PRESETS || saved.some((x) => x.id === sp.scenario)) ? sp.scenario : "base"
  const run = await runForecast(borrower.id, scenario, saved)
  const buffer = effectiveWatchBuffer(data.ctx)
  const covenants = data.covenants.filter((c) => c.facilityId === facility.id && c.active)

  const header = (
    <PageHeader
      title="Forward headroom"
      description="Each covenant tested on a forecast of the coming quarters, built from the latest twelve months of actual figures. Try the preset downside cases or your own drivers, save a forward certificate, or keep the forecast as the borrower's projected periods."
    />
  )

  const picker = (
    <form method="get" className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-3 sm:items-end lg:grid-cols-[1fr_1fr_1fr_auto]">
      <div className="space-y-1.5">
        <label htmlFor="fx-b" className="block text-sm font-medium">{data.ctx.perspective === "lender" ? "Borrower" : "Company"}</label>
        <select id="fx-b" name="borrower" defaultValue={borrower.id} className={selectCls}>
          {borrowersWithFacilities.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="fx-f" className="block text-sm font-medium">Facility</label>
        <select id="fx-f" name="facility" defaultValue={facility.id} className={selectCls}>
          {facilities.map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="fx-s" className="block text-sm font-medium">Scenario</label>
        <select id="fx-s" name="scenario" defaultValue={scenario} className={selectCls}>
          {Object.entries(PRESETS).map(([k, p]) => (
            <option key={k} value={k}>{p.name}</option>
          ))}
          {saved.map((x) => (
            <option key={x.id} value={x.id}>{x.name} (saved)</option>
          ))}
        </select>
      </div>
      <button type="submit" className={buttonVariants({ variant: "default", className: "sm:col-span-3 sm:justify-self-start lg:col-span-1" })}>Show</button>
    </form>
  )

  if ("error" in run) {
    return (
      <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
        {header}
        {picker}
        <Card>
          <CardContent className="space-y-2 py-6 text-sm">
            <p>{run.error}</p>
            <Link href={`/financials?borrower=${borrower.id}`} className="underline underline-offset-2">Open financial inputs</Link>
          </CardContent>
        </Card>
      </div>
    )
  }

  const forecastEnd = run.forecast[run.forecast.length - 1].periodEnd
  const horizonMonths = Math.max(1, monthIndex(forecastEnd) - monthIndex(data.today) + 1)
  const inWindow = (r: TestResult) => r.testDate > run.base.lastActual && r.testDate <= forecastEnd
  const resultsFor = (periods: typeof run.periods) =>
    covenants.map((c) => ({ covenant: c, results: runCovenant(c, periods, data.cures, { today: data.today, defaultWatchBufferPct: buffer, horizonMonths }).filter(inWindow) }))
  const rows = resultsFor(run.periods)
  const dates = [...new Set(rows.flatMap((r) => r.results.map((x) => x.testDate)))].sort()

  // The same covenants under each preset, for a side-by-side view of the tightest point.
  const presetRuns = await Promise.all(
    (Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map(async (k) => {
      const r = await runForecast(borrower.id, k, saved)
      return { key: k, name: PRESETS[k].name, rows: "error" in r ? [] : resultsFor(r.periods) }
    }),
  )
  const tightest = (results: TestResult[]) =>
    results.filter((r) => r.headroomPct !== null || r.status === "breach").sort((a, b) => (a.status === "breach" ? -1 : 0) - (b.status === "breach" ? -1 : 0) || (a.headroomPct ?? -9) - (b.headroomPct ?? -9))[0] ?? null
  const firstBreach = rows.flatMap((r) => r.results.filter((x) => x.status === "breach").map((x) => ({ c: r.covenant, x }))).sort((a, b) => a.x.testDate.localeCompare(b.x.testDate))[0]
  const savedNow = saved.find((x) => x.id === scenario)
  // Projections the borrower entered drive the Overview and Test calendar; this page models its own.
  const enteredProjections = data.periods.filter((p) => p.borrowerId === borrower.id && p.isProjection && p.source !== "forecast").length

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      {header}
      {picker}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border bg-card px-4 py-3">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Forecast from</p>
          <p className="mt-1 text-lg font-semibold">{fmtDate(run.base.lastActual)}</p>
          <p className="text-xs text-muted-foreground">Last actual period, {money.fmtCurrency(run.base.ltm.revenue)} revenue and {money.fmtCurrency(run.base.ltm.ebitda)} EBITDA over twelve months</p>
        </div>
        <div className="rounded-lg border bg-card px-4 py-3">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Scenario</p>
          <p className="mt-1 text-lg font-semibold">{run.scenarioName}</p>
          <p className="text-xs text-muted-foreground">{run.forecast.length} quarters to {fmtDate(forecastEnd)}</p>
        </div>
        <div className="rounded-lg border bg-card px-4 py-3">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">First projected breach</p>
          <p className={`mt-1 text-lg font-semibold ${firstBreach ? "text-negative" : "text-positive"}`}>{firstBreach ? fmtDate(firstBreach.x.testDate) : "None in the forecast"}</p>
          <p className="text-xs text-muted-foreground">{firstBreach ? covenantTitle(firstBreach.c) : `${covenants.length} covenant${covenants.length === 1 ? "" : "s"} tested`}</p>
        </div>
      </div>

      {enteredProjections > 0 && (
        <p className="text-xs text-muted-foreground">
          {borrower.name} also has {enteredProjections} projected period{enteredProjections === 1 ? "" : "s"} entered on Financial inputs. The Overview and Test calendar use those; the cases on this page are built from actual figures only, so their results can differ.
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Headroom by quarter: {facility.name}</CardTitle>
          <CardDescription>Projected result, headroom against the threshold in force, and status on each forecast test date. Watch means within {buffer}% of the threshold.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {covenants.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">This facility has no active covenants.</p>
          ) : (
            <table className="w-full min-w-max text-sm">
              <thead>
                <tr className="border-y">
                  <th className="sticky left-0 z-10 bg-card px-4 py-2 text-left font-medium">Covenant</th>
                  {dates.map((d) => (
                    <th key={d} className="px-3 py-2 text-right font-medium tabular-nums">{fmtDate(d)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map(({ covenant, results }) => (
                  <tr key={covenant.id}>
                    <td className="sticky left-0 z-10 bg-card px-4 py-2 font-medium">{covenantTitle(covenant)}</td>
                    {dates.map((d) => {
                      const r = results.find((x) => x.testDate === d)
                      return (
                        <td key={d} className="px-3 py-2 text-right align-top">
                          {r ? (
                            <div className="space-y-1">
                              <div className="tabular-nums">{fmtMetric(covenant.metric, r.value, money.fmtCurrencyCompact)} <span className="text-xs text-muted-foreground">vs {fmtMetric(covenant.metric, r.threshold, money.fmtCurrencyCompact)}</span></div>
                              <div className="text-xs tabular-nums text-muted-foreground">{fmtPct(r.headroomPct)} headroom</div>
                              <StatusBadge status={r.status} projected={r.projected} />
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">No test</span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {covenants.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Tightest point under each preset</CardTitle>
            <CardDescription>The lowest headroom each covenant reaches in the forecast window, for the base case and the two downside cases. Where a case breaches, the first breach date is shown.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-max text-sm">
              <thead>
                <tr className="border-y">
                  <th className="px-4 py-2 text-left font-medium">Covenant</th>
                  {presetRuns.map((p) => (
                    <th key={p.key} className="px-3 py-2 text-right font-medium">{p.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {covenants.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2 font-medium">{covenantTitle(c)}</td>
                    {presetRuns.map((p) => {
                      const results = p.rows.find((r) => r.covenant.id === c.id)?.results ?? []
                      const t = tightest(results)
                      // For a breach, the first breach date is what the borrower plans around.
                      const first = results.filter((r) => r.status === "breach").sort((a, b) => a.testDate.localeCompare(b.testDate))[0]
                      return (
                        <td key={p.key} className="px-3 py-2 text-right">
                          {first ? (
                            <span className="inline-flex items-center gap-2">
                              <span className="font-medium text-negative">Breach</span>
                              <span className="text-xs text-muted-foreground">from {fmtDate(first.testDate)}</span>
                            </span>
                          ) : t ? (
                            <span className="inline-flex items-center gap-2">
                              <span className="tabular-nums">{fmtPct(t.headroomPct)}</span>
                              <span className="text-xs text-muted-foreground">{fmtDate(t.testDate)}</span>
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">No test</span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Drivers: {run.scenarioName}</CardTitle>
            <CardDescription>{run.scenarioNote}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <table className="w-full text-sm">
              <tbody className="divide-y">
                {DRIVER_ROWS.map((d) => (
                  <tr key={d.key}>
                    <td className="py-1.5 text-muted-foreground">{d.label}</td>
                    <td className="py-1.5 text-right tabular-nums">{d.money ? money.fmtCurrency(run.drivers[d.key]) : run.drivers[d.key]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {run.base.notes.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                {run.base.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            )}
            {savedNow && <DeleteScenarioButton id={savedNow.id} borrowerId={borrower.id} facilityId={facility.id} />}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Use this forecast</CardTitle>
            <CardDescription>A forward certificate records the projected results on one date for the board or the lender conversation. It stays a draft and is marked as a forecast.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {covenants.length > 0 && <ForwardCertificateForm borrowerId={borrower.id} facilityId={facility.id} scenario={scenario} dates={dates} />}
            <div className="space-y-2 border-t pt-4">
              <p className="text-sm text-muted-foreground">Keep the forecast quarters as the borrower&apos;s projected periods, so the overview, the test calendar and early warnings use them.</p>
              <ApplyForecastForm borrowerId={borrower.id} scenario={scenario} quarters={run.forecast.length} />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Build your own scenario</CardTitle>
          <CardDescription>Start from the drivers above, change what you expect, and save. Saved scenarios stay with the {data.ctx.perspective === "lender" ? "borrower" : "company"} for the next quarter.</CardDescription>
        </CardHeader>
        <CardContent>
          <ScenarioForm borrowerId={borrower.id} facilityId={facility.id} drivers={run.drivers} />
        </CardContent>
      </Card>
    </div>
  )
}
