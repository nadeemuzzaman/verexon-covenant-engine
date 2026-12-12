import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { PageHeader } from "@/components/shared/page-header"
import { FacilityForm } from "@/components/covenants/forms"
import { getWorkspaceData } from "@/lib/data"

export const metadata: Metadata = { title: "Add facility" }

export default async function NewFacilityPage() {
  const data = await getWorkspaceData()
  if (!data) redirect("/pending")
  if (data.ctx.perspective === "lender" && data.borrowers.length === 0) redirect("/borrowers")
  const borrowers = data.ctx.perspective === "lender" ? data.borrowers : data.borrowers.filter((b) => !b.isSample)
  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader title="Add facility" description="The loan's terms. You add its covenants on the next screen." />
      <Card>
        <CardContent className="pt-6">
          <FacilityForm borrowers={borrowers} perspective={data.ctx.perspective} />
        </CardContent>
      </Card>
    </div>
  )
}
