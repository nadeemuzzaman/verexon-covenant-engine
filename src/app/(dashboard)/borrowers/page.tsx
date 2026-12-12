import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PageHeader } from "@/components/shared/page-header"
import { BorrowerForm } from "@/components/covenants/forms"
import { DeleteBorrowerButton } from "@/components/covenants/delete-buttons"
import { SampleBadge, StatusBadge } from "@/components/covenants/status-badge"
import { getWorkspaceData } from "@/lib/data"
import { STATUS_RANK } from "@/lib/covenants/engine"
import { makeMoneyFormatters } from "@/lib/format-prefs"
import { canManage } from "@/lib/workspace"

export const metadata: Metadata = { title: "Borrowers" }

export default async function BorrowersPage() {
  const data = await getWorkspaceData()
  if (!data) redirect("/pending")
  const money = makeMoneyFormatters({ units: data.ctx.displayUnits })
  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader title="Borrowers" description="The companies whose covenants this workspace monitors. Each has its own facilities and figures." isDemo={data.hasSample} />
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Add a borrower</CardTitle>
          <CardDescription>Then add its facilities and covenants.</CardDescription>
        </CardHeader>
        <CardContent>
          <BorrowerForm />
        </CardContent>
      </Card>
      {data.borrowers.length > 0 && (
        <Card className="py-0">
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Borrower</TableHead>
                  <TableHead>Sector</TableHead>
                  <TableHead className="text-right">Facilities</TableHead>
                  <TableHead className="text-right">Outstanding</TableHead>
                  <TableHead>Worst current status</TableHead>
                  <TableHead className="pr-6 text-right" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.borrowers.map((b) => {
                  const facs = data.facilities.filter((f) => f.borrowerId === b.id)
                  const statuses = data.views.filter((v) => v.borrower.id === b.id && v.current).map((v) => v.current!.status)
                  const worst = statuses.sort((x, y) => STATUS_RANK[x] - STATUS_RANK[y])[0]
                  return (
                    <TableRow key={b.id}>
                      <TableCell className="pl-6 font-medium">
                        <Link href={`/financials?borrower=${b.id}`} className="hover:underline">{b.name}</Link> {b.isSample && <SampleBadge />}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{b.sector ?? ""}</TableCell>
                      <TableCell className="text-right tabular-nums">{facs.length}</TableCell>
                      <TableCell className="text-right tabular-nums">{money.fmtCurrencyCompact(facs.reduce((s, f) => s + (f.outstanding ?? 0), 0))}</TableCell>
                      <TableCell>{worst ? <StatusBadge status={worst} /> : <span className="text-xs text-muted-foreground">Not tested</span>}</TableCell>
                      <TableCell className="pr-6 text-right">{canManage(data.ctx) && <DeleteBorrowerButton id={b.id} />}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
