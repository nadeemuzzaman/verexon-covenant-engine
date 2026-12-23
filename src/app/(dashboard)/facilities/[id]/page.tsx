import type { Metadata } from "next"
import { PIK_COMPOUNDING_LABEL, accreted, pikNext12m } from "@/lib/covenants/pik"
import { getDisplayCurrency } from "@/lib/display-currency"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { FileCheck2Icon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { buttonVariants } from "@/components/ui/button"
import { PageHeader } from "@/components/shared/page-header"
import { SampleBadge, StatusBadge } from "@/components/covenants/status-badge"
import { TrendChart, type TrendDatum } from "@/components/covenants/charts"
import { FigureSources } from "@/components/covenants/figure-sources"
import { CovenantForm, CureForm, FacilityForm } from "@/components/covenants/forms"
import { DeleteCovenantButton, DeleteCureButton, DeleteFacilityButton } from "@/components/covenants/delete-buttons"
import { DefinitionForm, DeleteDefinitionButton, LenderInviteForm, RevokeLenderButton } from "@/components/covenants/release-forms"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { FACILITY_TYPE_LABEL, getWorkspaceData } from "@/lib/data"
import { METRICS, metricFormHints } from "@/lib/covenants/metrics"
import { FREQUENCY_LABEL, testDates } from "@/lib/covenants/engine"
import { covenantTitle, fmtDate, fmtMetric, fmtPct, thresholdText } from "@/lib/covenants/format"
import { makeMoneyFormatters } from "@/lib/format-prefs"
import { canManage, effectiveWatchBuffer } from "@/lib/workspace"
import { loadObligations } from "@/lib/obligations-data"
import { OBLIGATION_LABEL, obligationItems, type ObligationStatus } from "@/lib/covenants/obligations"
import { DeleteObligationButton, DeliveryForm, ObligationForm, UndoDeliveryButton } from "@/components/covenants/obligation-forms"
import { cn } from "@/lib/utils"

const OBLIGATION_STYLE: Record<ObligationStatus, string> = {
  on_time: "border-positive/40 text-positive",
  late: "border-warning/40 text-warning",
  overdue: "border-negative/40 bg-negative/10 text-negative",
  due_soon: "border-warning/40 bg-warning/10 text-warning",
  upcoming: "border-border text-muted-foreground",
}

export const metadata: Metadata = { title: "Facility" }

const CURE_LABEL = { equity_cure: "Equity cure", waiver: "Waiver", threshold_reset: "Threshold reset" }

export default async function FacilityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const data = await getWorkspaceData()
  if (!data) redirect("/pending")
  const facility = data.facilities.find((f) => f.id === id)
  if (!facility) notFound()
  const borrower = data.borrowers.find((b) => b.id === facility.borrowerId)
  const views = data.views.filter((v) => v.facility.id === id)
  const borrowerPeriods = data.periods.filter((p) => p.borrowerId === facility.borrowerId)
  const money = makeMoneyFormatters({ units: data.ctx.displayUnits, ...(await getDisplayCurrency()) })
  const buffer = effectiveWatchBuffer(data.ctx)
  const hints = metricFormHints()
  const manage = canManage(data.ctx)
  const definitions = data.definitions.filter((d) => d.facilityId === id)
  const db = await createSupabaseServerClient()
  const { data: accessRows } = db
    ? await db.from("cov_lender_access").select("id, lender_email, status, invited_at, responded_at, note").eq("facility_id", id).in("status", ["invited", "active"]).order("invited_at")
    : { data: [] }
  const access = accessRows ?? []
  const reporting = await loadObligations(id)
  const reportingItems = obligationItems(reporting.obligations, reporting.deliveries, [facility], data.today)

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader
        title={facility.name}
        description={[borrower?.name, facility.lender, FACILITY_TYPE_LABEL[facility.facilityType], `matures ${fmtDate(facility.maturityDate)}`].filter(Boolean).join(" · ")}
        isDemo={facility.isSample}
        actions={
          <Link href={`/certificates?facility=${facility.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <FileCheck2Icon className="size-3.5" /> Certificates
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["Outstanding", money.fmtCurrency(facility.outstanding)],
          ["Commitment", money.fmtCurrency(facility.commitment)],
          ["Signed", fmtDate(facility.signedDate)],
          ["Status", facility.status === "active" ? "Active" : facility.status === "repaid" ? "Repaid" : "In default"],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg border bg-card px-4 py-3">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{k}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{v}</p>
          </div>
        ))}
      </div>

      {facility.pikRatePct !== null && facility.outstanding !== null && facility.status !== "repaid" && (
        <p className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground" data-pik-summary>
          Payment-in-kind interest of {facility.pikRatePct}% a year, added {PIK_COMPOUNDING_LABEL[facility.pikCompounding]}, adds about{" "}
          <span className="font-medium text-foreground tabular-nums">{money.fmtCurrency(pikNext12m(facility, data.today))}</span> to the amount owed in the next 12 months
          {facility.maturityDate && facility.maturityDate > data.today ? (
            <>
              ; about <span className="font-medium text-foreground tabular-nums">{money.fmtCurrency(accreted(facility, data.today, facility.maturityDate))}</span> is due at maturity on {fmtDate(facility.maturityDate)}.
            </>
          ) : (
            "."
          )}
        </p>
      )}

      {views.length === 0 && (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">No covenants on this facility yet. Add the first one below.</CardContent>
        </Card>
      )}

      {views.map((v) => {
        const def = METRICS[v.covenant.metric]
        const c = v.current
        const shown = c ?? v.results.find((r) => r.status !== "upcoming") ?? null
        const trend: TrendDatum[] = v.results
          .filter((r) => r.value !== null || r.status === "upcoming")
          .map((r) => ({
            date: r.testDate,
            actual: !r.projected && r.value !== null ? r.value : null,
            projected: r.projected && r.value !== null ? r.value : null,
            threshold: r.threshold,
          }))
        // Join the projection line to the last actual point.
        const lastActual = [...trend].reverse().find((t) => t.actual !== null)
        if (lastActual) lastActual.projected = lastActual.actual
        const cures = data.cures.filter((k) => k.covenantId === v.covenant.id)
        // COV-40: a cure, waiver or reset on a date the schedule doesn't test is never applied.
        const lastCure = cures.reduce((m, k) => (k.testDate > m ? k.testDate : m), v.covenant.firstTestDate)
        const scheduled = new Set(testDates(v.covenant, lastCure, 1200))
        const pastDates = v.results.filter((r) => r.testDate <= data.today || r.value !== null).map((r) => r.testDate)
        return (
          <Card key={v.covenant.id} id={v.covenant.id} className="scroll-mt-20">
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle className="font-heading text-lg">{covenantTitle(v.covenant)}</CardTitle>
                  <CardDescription>
                    {thresholdText(v.covenant.metric, v.covenant.threshold, money.fmtCurrency)}
                    {v.covenant.stepDowns.length > 0 && `, stepping to ${v.covenant.stepDowns.map((s) => `${fmtMetric(v.covenant.metric, s.threshold, money.fmtCurrencyCompact)} from ${fmtDate(s.effectiveFrom)}`).join(", ")}`}
                    {" · "}
                    {FREQUENCY_LABEL[v.covenant.frequency]} from {fmtDate(v.covenant.firstTestDate)}
                    {(v.covenant.frequencyChanges ?? []).map((c) => `, ${FREQUENCY_LABEL[c.frequency].toLowerCase()} from ${fmtDate(c.from)}`).join("")}
                    {v.covenant.clauseReference && ` · ${v.covenant.clauseReference}`}
                    {!v.covenant.active && " · Inactive"}
                  </CardDescription>
                </div>
                {c && <StatusBadge status={c.status} projected={c.projected} provisional={c.provisional} className="text-sm" />}
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              {shown && (
                <div className="grid gap-5 lg:grid-cols-5">
                  <div className="space-y-3 lg:col-span-2">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-md border px-3 py-2">
                        <p className="text-xs text-muted-foreground">Result at {fmtDate(shown.testDate)}</p>
                        <p className="text-xl font-semibold tabular-nums">{fmtMetric(v.covenant.metric, shown.value, money.fmtCurrencyCompact)}</p>
                      </div>
                      <div className="rounded-md border px-3 py-2">
                        <p className="text-xs text-muted-foreground">Threshold</p>
                        <p className="text-xl font-semibold tabular-nums">{fmtMetric(v.covenant.metric, shown.threshold, money.fmtCurrencyCompact)}</p>
                      </div>
                      <div className="rounded-md border px-3 py-2">
                        <p className="text-xs text-muted-foreground">Headroom</p>
                        <p className="text-xl font-semibold tabular-nums">{fmtPct(shown.headroomPct)}</p>
                      </div>
                    </div>
                    {shown.cushion && (
                      <p className="text-sm">
                        <span className="text-muted-foreground">{shown.cushion.label} </span>
                        <span className="font-medium tabular-nums">{money.fmtCurrency(shown.cushion.amount)}</span>
                        {shown.cushion.pctOfBase !== null && <span className="text-muted-foreground"> ({fmtPct(shown.cushion.pctOfBase)})</span>}
                        <span className="text-muted-foreground"> before a breach.</span>
                      </p>
                    )}
                    {shown.components.length > 0 && (
                      <FigureSources components={shown.components} result={shown} periods={borrowerPeriods} fmt={money.fmtCurrency} />
                    )}
                    {shown.provisional && shown.provisional.length > 0 && (
                      <div className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
                        <p className="font-medium text-foreground">Provisional until the inputs are reviewed</p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
                          {shown.provisional.map((n, i) => (
                            <li key={i}>{n}</li>
                          ))}
                        </ul>
                        <Link href="/financials" className="mt-1 inline-block text-foreground underline underline-offset-2">Review inputs</Link>
                      </div>
                    )}
                    {shown.notes.length > 0 && (
                      <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                        {shown.notes.map((n, i) => (
                          <li key={i}>{n}</li>
                        ))}
                      </ul>
                    )}
                    <p className="text-xs text-muted-foreground"><span className="font-medium text-foreground">Calculation:</span> {def.formula}.</p>
                    {v.covenant.definition && (
                      <p className="rounded-md border px-3 py-2 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">Agreement wording: </span>
                        {v.covenant.definition}
                      </p>
                    )}
                  </div>
                  <div className="lg:col-span-3">
                    <p className="mb-1 text-xs text-muted-foreground">
                      {def.kind === "ratio" ? "Times (x)" : money.unitLabel}. Solid line: results. Dashed: projections. Grey dashed: threshold.
                    </p>
                    {trend.length > 1 ? <TrendChart data={trend} kind={def.kind} operator={def.operator} /> : <p className="text-sm text-muted-foreground">The trend appears once there are two test results.</p>}
                  </div>
                </div>
              )}
              {!shown && v.covenant.active && <p className="text-sm text-muted-foreground">No test result yet. The first test is on {fmtDate(v.covenant.firstTestDate)}.</p>}

              {v.results.length > 0 && (
                <details className="group rounded-md border">
                  <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Every test ({v.results.length})</summary>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="pl-3">Test date</TableHead>
                          <TableHead className="text-right">Threshold</TableHead>
                          <TableHead className="text-right">Result</TableHead>
                          <TableHead className="text-right">Headroom</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="pr-3">Note</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {[...v.results].reverse().map((r) => (
                          <TableRow key={r.testDate}>
                            <TableCell className="pl-3 tabular-nums">{fmtDate(r.testDate)}</TableCell>
                            <TableCell className="text-right tabular-nums">{fmtMetric(v.covenant.metric, r.threshold, money.fmtCurrencyCompact)}</TableCell>
                            <TableCell className="text-right tabular-nums">{fmtMetric(v.covenant.metric, r.value, money.fmtCurrencyCompact)}</TableCell>
                            <TableCell className="text-right tabular-nums">{fmtPct(r.headroomPct)}</TableCell>
                            <TableCell><StatusBadge status={r.status} projected={r.projected} provisional={r.provisional} remediedAt={r.deemedRemediedAt ? fmtDate(r.deemedRemediedAt) : null} /></TableCell>
                            <TableCell className="max-w-sm truncate pr-3 text-xs text-muted-foreground" title={r.notes.join(" ")}>{r.notes[0] ?? ""}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </details>
              )}

              {cures.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Cures, waivers and resets</p>
                  <ul className="divide-y rounded-md border text-sm">
                    {cures.map((k) => (
                      <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <span>
                          <span className="font-medium">{CURE_LABEL[k.kind]}</span> for {fmtDate(k.testDate)}
                          {k.amount !== null && `: ${money.fmtCurrency(k.amount)}`}
                          {k.resetThreshold !== null && `: ${fmtMetric(v.covenant.metric, k.resetThreshold, money.fmtCurrencyCompact)}`}
                          {k.reference && <span className="text-muted-foreground"> ({k.reference})</span>}
                          {!scheduled.has(k.testDate) && (
                            <span className="block text-xs text-warning" data-off-schedule>
                              {fmtDate(k.testDate)} is not a test date under this covenant&apos;s schedule, so this isn&apos;t applied. Delete it, or record it again on a test date.
                            </span>
                          )}
                        </span>
                        <DeleteCureButton id={k.id} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {pastDates.length > 0 && (
                  <details className="w-full rounded-md border">
                    <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Record an equity cure, waiver or reset</summary>
                    <div className="border-t p-3">
                      <CureForm covenantId={v.covenant.id} testDates={pastDates} cureAllowed={v.covenant.equityCureAllowed} today={data.today} />
                    </div>
                  </details>
                )}
                <details className="w-full rounded-md border">
                  <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Edit this covenant</summary>
                  <div className="space-y-4 border-t p-3">
                    <CovenantForm facilityId={facility.id} covenant={v.covenant} defaultBuffer={buffer} definitions={definitions} hints={hints} />
                    <DeleteCovenantButton id={v.covenant.id} />
                  </div>
                </details>
              </div>
            </CardContent>
          </Card>
        )
      })}

      <Card id="add-covenant" className="scroll-mt-20">
        <CardHeader>
          <CardTitle className="text-sm">Add a covenant</CardTitle>
          <CardDescription>Pick from the library, then enter the agreement&apos;s threshold, test dates and wording.</CardDescription>
        </CardHeader>
        <CardContent>
          <CovenantForm facilityId={facility.id} defaultBuffer={buffer} definitions={definitions} hints={hints} />
        </CardContent>
      </Card>

      <Card id="definitions" className="scroll-mt-20">
        <CardHeader>
          <CardTitle className="text-sm">EBITDA as the agreement defines it</CardTitle>
          <CardDescription>
            Which add-backs the agreement permits, their caps and any limit on cash netting. Each covenant that uses EBITDA can follow one of these definitions; its result then shows the bridge from reported EBITDA to the covenant figure.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {definitions.map((d) => (
            <details key={d.id} className="rounded-md border">
              <summary className="cursor-pointer px-3 py-2 text-sm">
                <span className="font-medium">{d.name}</span>
                {d.clauseReference && <span className="text-muted-foreground"> · {d.clauseReference}</span>}
                <span className="text-muted-foreground">
                  {" · "}
                  {d.capPct !== null || d.capAmount !== null
                    ? `add-backs capped at ${[d.capPct !== null ? `${d.capPct}% of EBITDA ${d.capBasis === "adjusted" ? "after" : "before"} add-backs` : null, d.capAmount !== null ? money.fmtCurrency(d.capAmount) : null].filter(Boolean).join(" or ")}`
                    : "no overall cap"}
                  {" · used by "}
                  {views.filter((v) => v.covenant.definitionId === d.id).length} covenant(s)
                </span>
              </summary>
              <div className="space-y-4 border-t p-3">
                <DefinitionForm facilityId={facility.id} definition={d} />
                <DeleteDefinitionButton id={d.id} />
              </div>
            </details>
          ))}
          <details className="rounded-md border">
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Add a definition</summary>
            <div className="border-t p-3">
              <DefinitionForm facilityId={facility.id} />
            </div>
          </details>
        </CardContent>
      </Card>

      {data.ctx.perspective === "borrower" && (
      <Card id="lender-access" className="scroll-mt-20">
        <CardHeader>
          <CardTitle className="text-sm">Lender access</CardTitle>
          <CardDescription>
            Invite the lender&apos;s contact to a shared view of this facility. They see the certificates you send, accept them or return them with a reason, and every step is recorded. They never see your other facilities or raw figures beyond what a certificate shows.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {access.length > 0 && (
            <ul className="divide-y rounded-md border text-sm">
              {access.map((a) => (
                <li key={String(a.id)} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span>
                    <span className="font-medium">{String(a.lender_email)}</span>
                    <span className="text-muted-foreground">
                      {a.status === "active" ? ` · access since ${fmtDate(String(a.responded_at).slice(0, 10))}` : ` · invited ${fmtDate(String(a.invited_at).slice(0, 10))}, not yet accepted`}
                    </span>
                  </span>
                  {manage && <RevokeLenderButton id={String(a.id)} />}
                </li>
              ))}
            </ul>
          )}
          {access.length === 0 && <p className="text-sm text-muted-foreground">No lender has access yet.</p>}
          {manage ? (
            <LenderInviteForm facilityId={facility.id} />
          ) : (
            <p className="text-xs text-muted-foreground">Only the workspace owner can invite a lender.</p>
          )}
        </CardContent>
      </Card>
      )}

      <Card id="reporting" className="scroll-mt-20" data-reporting>
        <CardHeader>
          <CardTitle className="text-sm">Reporting obligations</CardTitle>
          <CardDescription>
            What the agreement requires you to deliver besides the compliance certificate, such as audited accounts or management accounts, and how many days after each period end. Each period&apos;s due date is worked out here; record the date each item went to the lender.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {reporting.obligations.length === 0 && <p className="text-sm text-muted-foreground">No reporting obligations recorded for this facility.</p>}
          {reporting.obligations.map((o) => {
            const items = reportingItems.filter((i) => i.obligationId === o.id)
            return (
              <div key={o.id} className="rounded-md border" data-obligation={o.label}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2">
                  <p className="text-sm">
                    <span className="font-medium">{o.label}</span>
                    <span className="text-muted-foreground">
                      {" · "}
                      {FREQUENCY_LABEL[o.frequency].toLowerCase()}, due {o.dueDays} days after each period end
                      {o.clauseReference ? ` · clause ${o.clauseReference}` : ""}
                      {!o.active ? " · not tracked" : ""}
                    </span>
                  </p>
                </div>
                {o.active && items.length > 0 && (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-3">Period end</TableHead>
                        <TableHead>Due</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="pr-3 text-right">Delivery</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[...items].reverse().map((i) => (
                        <TableRow key={i.periodEnd}>
                          <TableCell className="pl-3 tabular-nums">{fmtDate(i.periodEnd)}</TableCell>
                          <TableCell className="tabular-nums">{fmtDate(i.dueDate)}</TableCell>
                          <TableCell>
                            <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-xs", OBLIGATION_STYLE[i.status])}>
                              {OBLIGATION_LABEL[i.status]}
                              {i.status === "overdue" ? `, ${-i.daysLeft} day${i.daysLeft === -1 ? "" : "s"} late` : i.status === "due_soon" ? `, ${i.daysLeft} day${i.daysLeft === 1 ? "" : "s"} left` : ""}
                            </span>
                          </TableCell>
                          <TableCell className="pr-3">
                            <div className="flex justify-end">
                              {i.delivery ? (
                                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                                  {fmtDate(i.delivery.deliveredOn)}
                                  <UndoDeliveryButton id={i.delivery.id} />
                                </span>
                              ) : (
                                <DeliveryForm obligationId={o.id} periodEnd={i.periodEnd} today={data.today} />
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
                {o.active && items.length === 0 && <p className="border-t px-3 py-2 text-xs text-muted-foreground">The first period ends {fmtDate(o.firstPeriodEnd)}; due dates appear once it has passed.</p>}
                <details className="border-t">
                  <summary className="cursor-pointer px-3 py-2 text-xs text-muted-foreground">Edit</summary>
                  <div className="space-y-3 border-t p-3">
                    <ObligationForm facilityId={facility.id} obligation={o} />
                    {manage && <DeleteObligationButton id={o.id} />}
                  </div>
                </details>
              </div>
            )
          })}
          <details className="rounded-md border" open={reporting.obligations.length === 0}>
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Add an obligation</summary>
            <div className="border-t p-3">
              <ObligationForm facilityId={facility.id} />
            </div>
          </details>
        </CardContent>
      </Card>

      <details className="rounded-lg border bg-card">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Edit facility details {facility.isSample && <SampleBadge />}</summary>
        <div className="space-y-4 border-t p-4">
          <FacilityForm facility={facility} borrowers={data.borrowers} perspective={data.ctx.perspective} />
          {manage && <DeleteFacilityButton id={facility.id} />}
        </div>
      </details>
    </div>
  )
}
