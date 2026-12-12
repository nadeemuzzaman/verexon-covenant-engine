import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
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
    </div>
  )
}
