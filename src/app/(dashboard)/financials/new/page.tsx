import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { PageHeader } from "@/components/shared/page-header"
import { PeriodForm } from "@/components/covenants/financial-forms"
import { getWorkspaceData } from "@/lib/data"

export const metadata: Metadata = { title: "Enter a period" }

export default async function NewPeriodPage({ searchParams }: { searchParams: Promise<{ borrower?: string }> }) {
  const [{ borrower }, data] = await Promise.all([searchParams, getWorkspaceData()])
  if (!data) redirect("/pending")
  const borrowers = data.ctx.perspective === "lender" ? data.borrowers : data.borrowers.filter((b) => !b.isSample)
  if (data.ctx.perspective === "lender" && borrowers.length === 0) redirect("/borrowers")
  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader title="Enter a period" description="Figures for one period. The period is checked when you save; anything unusual is flagged for review, never changed." />
      <Card>
        <CardContent className="pt-6">
          <PeriodForm borrowers={borrowers.map((b) => ({ id: b.id, name: b.name }))} initial={{ borrowerId: borrower }} />
        </CardContent>
      </Card>
    </div>
  )
}
