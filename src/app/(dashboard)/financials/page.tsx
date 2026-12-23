import type { Metadata } from "next"
import { getDisplayCurrency } from "@/lib/display-currency"
import { EvidenceBadge } from "@/components/covenants/evidence-badge"
import { periodGrade } from "@/lib/covenants/evidence"
import Link from "next/link"
import { redirect } from "next/navigation"
import { AlertTriangleIcon, CheckCircle2Icon, InfoIcon, PencilIcon, PlusIcon, DownloadIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { PageHeader } from "@/components/shared/page-header"
import { CfoImportForm, ReviewForm, UploadForm } from "@/components/covenants/financial-forms"
import { DeletePeriodButton } from "@/components/covenants/delete-buttons"
import { getWorkspaceData } from "@/lib/data"
import { FIELD_LABELS, formatPeriodLabel } from "@/lib/covenants/periods"
import { findGaps, requiredFields } from "@/lib/covenants/data-quality"
import { FINANCIAL_FIELDS } from "@/lib/covenants/types"
import { fmtDate } from "@/lib/covenants/format"
import { makeMoneyFormatters } from "@/lib/format-prefs"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Financial inputs" }

const SOURCE = { manual: "Entered", upload: "Uploaded", cfo_suite: "CFO Suite", sample: "Sample", forecast: "Forecast" }

export default async function FinancialsPage({ searchParams }: { searchParams: Promise<{ borrower?: string }> }) {
  const [{ borrower: wanted }, data] = await Promise.all([searchParams, getWorkspaceData()])
  if (!data) redirect("/pending")
  const money = makeMoneyFormatters({ units: data.ctx.displayUnits, ...(await getDisplayCurrency()) })
  const lender = data.ctx.perspective === "lender"

  const borrowers = data.borrowers
  const borrower = borrowers.find((b) => b.id === wanted) ?? borrowers.find((b) => !b.isSample) ?? borrowers[0]
  const periods = borrower ? data.periods.filter((p) => p.borrowerId === borrower.id).sort((a, b) => (a.periodEnd === b.periodEnd ? a.periodMonths - b.periodMonths : a.periodEnd.localeCompare(b.periodEnd))) : []
  const facIds = new Set(data.facilities.filter((f) => f.borrowerId === borrower?.id).map((f) => f.id))
  const required = new Set(requiredFields(data.covenants.filter((c) => facIds.has(c.facilityId))))
  const gaps = findGaps(periods)

  const db = await createSupabaseServerClient()
  const cfo = db ? await db.rpc("cov_cfo_periods") : null
  const cfoCount = Array.isArray(cfo?.data) ? cfo.data.length : 0

  // For lenders, uploads go to the borrower chosen; for a company, to its own record.
  const uploadTargets = lender ? borrowers.filter((b) => !b.isSample || b.id === borrower?.id) : borrowers.filter((b) => !b.isSample)
  const flagged = periods.filter((p) => (data.issues.get(p.id) ?? []).some((i) => i.severity === "warning"))

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader
        title="Financial inputs"
        description="The figures every test is calculated from, one column per period. Each period is checked on the way in; nothing is corrected for you. Flags need a reviewer's note before a certificate using them can be approved."
        isDemo={Boolean(borrower?.isSample)}
        actions={
          <div className="flex flex-wrap gap-2">
            {borrower && periods.length > 0 && (
              <a href={`/api/inputs?borrower=${borrower.id}`} className={buttonVariants({ size: "sm", variant: "outline" })} data-export-inputs>
                <DownloadIcon className="size-3.5" /> Download as Excel
              </a>
            )}
            <Link href={`/financials/new${borrower ? `?borrower=${borrower.id}` : ""}`} className={buttonVariants({ size: "sm", variant: "outline" })}>
              <PlusIcon className="size-3.5" /> Enter a period
            </Link>
          </div>
        }
      />

      {borrowers.length > 1 && (
        <nav aria-label="Borrowers" className="flex flex-wrap gap-1.5">
          {borrowers.map((b) => (
            <Link
              key={b.id}
              href={`/financials?borrower=${b.id}`}
              className={cn("rounded-full border px-3 py-1 text-sm", b.id === borrower?.id ? "border-primary bg-primary/10 font-medium" : "text-muted-foreground hover:bg-muted")}
            >
              {b.name}
            </Link>
          ))}
        </nav>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Upload figures</CardTitle>
            <CardDescription>Fill the template (one column per period) and upload it. Errors stop the import and say which cell to fix. Books in another currency are converted to US dollars: add a Currency row, as the template explains.</CardDescription>
          </CardHeader>
          <CardContent>
            <UploadForm borrowers={uploadTargets.map((b) => ({ id: b.id, name: b.name }))} borrowerId={borrower?.id} />
          </CardContent>
        </Card>
        {cfoCount > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Import from CFO Suite</CardTitle>
              <CardDescription>Same workspace, same login.</CardDescription>
            </CardHeader>
            <CardContent>
              <CfoImportForm borrowers={uploadTargets.map((b) => ({ id: b.id, name: b.name }))} borrowerId={borrower?.id} count={cfoCount} />
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">What the tests need</CardTitle>
              <CardDescription>{required.size ? "Figures your active covenants use. The rest are optional." : "Add covenants first; this list then shows which figures they use."}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-1.5">
              {[...required].map((f) => (
                <span key={f} className="rounded-full border px-2.5 py-0.5 text-xs">{FIELD_LABELS[f]}</span>
              ))}
              <p className="w-full pt-2 text-xs text-muted-foreground">Twelve-month tests need every month of the year covered: four quarters, twelve months, or a mix. Statements already in CFO Suite can be imported here once uploaded there.</p>
            </CardContent>
          </Card>
        )}
      </div>

      {!borrower || periods.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">No figures yet{borrower ? ` for ${borrower.name}` : ""}. Upload the template or enter a period.</CardContent>
        </Card>
      ) : (
        <>
          <Card className="py-0">
            <CardHeader className="pt-5">
              <CardTitle className="text-sm">{borrower.name}</CardTitle>
              <CardDescription>{money.unitLabel}. Shaded columns are projections. Bold rows are required by active covenants.</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full min-w-max text-sm">
                <thead>
                  <tr className="border-y">
                    <th className="sticky left-0 z-10 bg-card px-4 py-2 text-left font-medium">Line item</th>
                    {periods.map((p) => {
                      const issues = (data.issues.get(p.id) ?? []).filter((i) => i.severity === "warning")
                      return (
                        <th key={p.id} className={cn("px-3 py-2 text-right align-bottom font-medium", p.isProjection && "bg-chart-1/5")}>
                          <div className="tabular-nums">{formatPeriodLabel(p.periodEnd, p.periodMonths)}</div>
                          <div className="flex items-center justify-end gap-1.5 text-[11px] font-normal text-muted-foreground">
                            {p.isProjection ? "Projection · " : ""}
                            {SOURCE[p.source]}
                            <EvidenceBadge grade={periodGrade(p)} />
                          </div>
                          <div className="mt-0.5 text-[11px] font-normal">
                            {issues.length === 0 ? (
                              <span className="text-positive">No flags</span>
                            ) : p.reviewedAt ? (
                              <span className="text-positive">Reviewed</span>
                            ) : (
                              <span className="text-warning">{issues.length} to review</span>
                            )}
                          </div>
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {FINANCIAL_FIELDS.map((f) => (
                    <tr key={f}>
                      <td className={cn("sticky left-0 z-10 bg-card px-4 py-1.5", required.has(f) ? "font-medium" : "text-muted-foreground")}>{FIELD_LABELS[f]}</td>
                      {periods.map((p) => {
                        const v = p.values[f]
                        const flaggedCell = (data.issues.get(p.id) ?? []).some((i) => i.field === f && i.severity === "warning")
                        return (
                          <td key={p.id} className={cn("px-3 py-1.5 text-right tabular-nums", p.isProjection && "bg-chart-1/5", flaggedCell && "text-warning", v === null || v === undefined ? "text-muted-foreground/60" : "")}>
                            {v === null || v === undefined ? "blank" : money.fmtCurrency(v)}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                  <tr>
                    <td className="sticky left-0 z-10 bg-card px-4 py-1.5 text-muted-foreground">Itemised EBITDA adjustments</td>
                    {periods.map((p) => {
                      const items = p.adjustments ?? []
                      const total = items.reduce((sum, a) => sum + a.amount, 0)
                      return (
                        <td key={p.id} className={cn("px-3 py-1.5 text-right tabular-nums", p.isProjection && "bg-chart-1/5")}>
                          <Link href={`/financials/${p.id}#adjustments`} className="underline-offset-2 hover:underline">
                            {items.length ? `${money.fmtCurrency(total)} (${items.length})` : <span className="text-muted-foreground/60">add</span>}
                          </Link>
                        </td>
                      )
                    })}
                  </tr>
                  <tr>
                    <td className="sticky left-0 z-10 bg-card px-4 py-2" />
                    {periods.map((p) => (
                      <td key={p.id} className={cn("px-3 py-2 text-right", p.isProjection && "bg-chart-1/5")}>
                        <div className="flex justify-end gap-1">
                          <Link href={`/financials/${p.id}`} className={buttonVariants({ variant: "ghost", size: "xs" })}>
                            <PencilIcon className="size-3" /> Edit
                          </Link>
                          <DeletePeriodButton id={p.id} />
                        </div>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </CardContent>
          </Card>

          {gaps.length > 0 && (
            <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-sm">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-warning" />
              <span>{gaps.join(" ")} Twelve-month tests that need these months will show Data needed.</span>
            </p>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Checks on these figures</CardTitle>
              <CardDescription>
                {flagged.length === 0 ? "No flags. Every period passed the checks." : `${flagged.filter((p) => !p.reviewedAt).length} of ${flagged.length} flagged period${flagged.length === 1 ? "" : "s"} ${flagged.filter((p) => !p.reviewedAt).length === 1 ? "still needs" : "still need"} a reviewer's note.`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {periods
                .filter((p) => (data.issues.get(p.id) ?? []).length > 0)
                .map((p) => {
                  const issues = data.issues.get(p.id) ?? []
                  const warnings = issues.filter((i) => i.severity === "warning")
                  return (
                    <div key={p.id} className="space-y-2 rounded-md border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium">{formatPeriodLabel(p.periodEnd, p.periodMonths)}{p.isProjection ? " (projection)" : ""}</p>
                        {p.reviewedAt && (
                          <span className="inline-flex items-center gap-1 text-xs text-positive">
                            <CheckCircle2Icon className="size-3.5" /> Reviewed {fmtDate(p.reviewedAt.slice(0, 10))}{p.reviewNote ? `: ${p.reviewNote}` : ""}
                          </span>
                        )}
                      </div>
                      <ul className="space-y-1.5">
                        {issues.map((i, k) => (
                          <li key={k} className="flex gap-2 text-sm">
                            {i.severity === "warning" ? <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0 text-warning" /> : <InfoIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />}
                            <span>
                              {i.message}
                              {i.fix && <span className="block text-xs text-muted-foreground">{i.fix}</span>}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {warnings.length > 0 && !p.reviewedAt && <ReviewForm periodId={p.id} />}
                    </div>
                  )
                })}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
