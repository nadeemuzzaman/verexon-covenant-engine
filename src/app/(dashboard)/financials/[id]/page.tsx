import type { Metadata } from "next"
import { getDisplayCurrency } from "@/lib/display-currency"
import { notFound, redirect } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { AdjustmentForm, DeleteAdjustmentButton } from "@/components/covenants/release-forms"
import { ADJUSTMENT_LABEL } from "@/lib/covenants/ebitda"
import { makeMoneyFormatters } from "@/lib/format-prefs"
import { PageHeader } from "@/components/shared/page-header"
import { PeriodForm } from "@/components/covenants/financial-forms"
import { getWorkspaceData } from "@/lib/data"
import { formatPeriodLabel } from "@/lib/covenants/periods"

export const metadata: Metadata = { title: "Edit period" }

export default async function EditPeriodPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const data = await getWorkspaceData()
  if (!data) redirect("/pending")
  const p = data.periods.find((x) => x.id === id)
  if (!p) notFound()
  const borrower = data.borrowers.find((b) => b.id === p.borrowerId)
  const money = makeMoneyFormatters({ units: data.ctx.displayUnits, ...(await getDisplayCurrency()) })
  const items = p.adjustments ?? []
  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader
        title={`Edit ${formatPeriodLabel(p.periodEnd, p.periodMonths)}`}
        description={`${borrower?.name ?? ""}. Saving any change clears the review, so the period is checked again before a certificate uses it. The old figures stay in the activity log.`}
        isDemo={p.source === "sample"}
      />
      <Card>
        <CardContent className="pt-6">
          <PeriodForm
            borrowers={borrower ? [{ id: borrower.id, name: borrower.name }] : []}
            initial={{ id: p.id, borrowerId: p.borrowerId, periodEnd: p.periodEnd, periodMonths: p.periodMonths, isProjection: p.isProjection, values: p.values }}
          />
        </CardContent>
      </Card>
      <Card id="adjustments" className="scroll-mt-20">
        <CardHeader>
          <CardTitle className="text-sm">Itemised EBITDA adjustments</CardTitle>
          <CardDescription>
            Record each add-back or deduction with its kind and evidence, so the agreement&apos;s rules and caps can be applied to it. Use these instead of the single &quot;EBITDA adjustments&quot; figure above; if both are entered, both count.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {items.length > 0 ? (
            <ul className="divide-y rounded-md border text-sm">
              {items.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span>
                    <span className="font-medium tabular-nums">{money.fmtCurrency(a.amount)}</span>
                    <span className="text-muted-foreground"> · {ADJUSTMENT_LABEL[a.category]}{a.basis === "test_date" ? " (as at this period end)" : ""} · </span>
                    {a.description}
                    {a.evidence && <span className="text-muted-foreground"> ({a.evidence})</span>}
                  </span>
                  <DeleteAdjustmentButton id={a.id} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No itemised adjustments for this period.</p>
          )}
          <AdjustmentForm financialId={p.id} />
        </CardContent>
      </Card>
    </div>
  )
}
