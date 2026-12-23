import type { Metadata } from "next"
import { getDisplayCurrency } from "@/lib/display-currency"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PageHeader } from "@/components/shared/page-header"
import { BorrowerForm, BorrowerRatingForm } from "@/components/covenants/forms"
import { ratingLabel } from "@/lib/covenants/watchlist"
import { fmtDate } from "@/lib/covenants/format"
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
  const money = makeMoneyFormatters({ units: data.ctx.displayUnits, ...(await getDisplayCurrency()) })
  const lender = data.ctx.perspective === "lender"
  const manage = canManage(data.ctx)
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
                  {lender && <TableHead>Risk rating</TableHead>}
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
                      {lender && (
                        <TableCell>
                          <span className={b.riskRating && b.riskRating >= 4 ? "text-negative" : b.riskRating === 3 ? "text-warning" : ""}>{ratingLabel(b.riskRating)}</span>
                          {b.onWatchlist && <span className="ml-2 rounded-full border border-warning/50 px-2 py-0.5 text-xs text-warning">Watchlist</span>}
                        </TableCell>
                      )}
                      <TableCell className="pr-6 text-right">{canManage(data.ctx) && <DeleteBorrowerButton id={b.id} />}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      {lender && manage && data.borrowers.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Risk rating and watchlist</CardTitle>
            <CardDescription>Your internal grade for each borrower, 1 strong to 5 doubtful. The engine never sets it; it only suggests watchlist entries on the overview. Every change is in the activity log.</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {data.borrowers.map((b) => (
              <details key={b.id} className="group py-3 first:pt-0 last:pb-0">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm [&::-webkit-details-marker]:hidden">
                  <span className="font-medium">{b.name}</span>
                  <span className="text-muted-foreground">
                    {ratingLabel(b.riskRating)}
                    {b.onWatchlist ? " · on the watchlist" : ""}
                    {b.ratedAt ? ` · changed ${fmtDate(b.ratedAt.slice(0, 10))}` : ""}
                  </span>
                </summary>
                <div className="pt-3">
                  <BorrowerRatingForm borrower={b} />
                </div>
              </details>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
