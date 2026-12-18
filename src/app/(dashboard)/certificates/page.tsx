import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PageHeader } from "@/components/shared/page-header"
import { PrepareCertificateForm } from "@/components/covenants/certificate-controls"
import { getWorkspaceData, toCertificate } from "@/lib/data"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { fmtDate } from "@/lib/covenants/format"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Compliance certificates" }

const STATUS_STYLE: Record<string, string> = {
  draft: "border-border text-muted-foreground",
  reviewed: "border-chart-1/40 text-chart-1",
  approved: "border-positive/40 bg-positive/10 text-positive",
  withdrawn: "border-border text-muted-foreground line-through",
}

export default async function CertificatesPage({ searchParams }: { searchParams: Promise<{ facility?: string }> }) {
  const [{ facility: pre }, data] = await Promise.all([searchParams, getWorkspaceData()])
  if (!data) redirect("/pending")
  const db = await createSupabaseServerClient()
  const { data: rows } = db ? await db.from("cov_certificates").select("*").order("test_date", { ascending: false }).order("prepared_at", { ascending: false }) : { data: [] }
  const certs = (rows ?? []).map(toCertificate)
  const facilityName = new Map(data.facilities.map((f) => [f.id, f.name]))

  const options = data.facilities
    .filter((f) => f.status !== "repaid")
    .map((f) => {
      // A date is offered only when every covenant tested on it has an actual
      // result, because the certificate must cover the whole facility.
      const ready = new Map<string, boolean>()
      for (const v of data.views.filter((x) => x.facility.id === f.id)) {
        for (const r of v.results) {
          if (r.testDate > data.today) continue
          const ok = r.value !== null && !r.projected && r.status !== "not_available" && r.status !== "upcoming"
          ready.set(r.testDate, (ready.get(r.testDate) ?? true) && ok)
        }
      }
      const dates = [...ready].filter(([, ok]) => ok).map(([d]) => d)
      return { id: f.id, name: f.name, dates: dates.sort().reverse() }
    })

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader
        title="Compliance certificates"
        description="A certificate freezes the results for one facility and test date. It is prepared, reviewed, then approved by the workspace owner, and can't be approved if the figures behind it change."
      />
      {options.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Prepare a certificate</CardTitle>
            <CardDescription>Only actual figures are used, never projections. Test dates without the figures needed are not offered.</CardDescription>
          </CardHeader>
          <CardContent>
            <PrepareCertificateForm facilities={options} preselect={pre} />
          </CardContent>
        </Card>
      )}
      <Card className="py-0">
        <CardContent className="overflow-x-auto p-0">
          {certs.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-muted-foreground">No certificates yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Facility</TableHead>
                  <TableHead>Test date</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-6">Prepared</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {certs.map((c) => {
                  const breaches = c.snapshot.results.filter((r) => r.status === "breach").length
                  return (
                    <TableRow key={c.id}>
                      <TableCell className="pl-6 font-medium">
                        <Link href={`/certificates/${c.id}`} className="hover:underline">{facilityName.get(c.facilityId) ?? c.snapshot.facility.name}</Link>
                      </TableCell>
                      <TableCell className="tabular-nums">{fmtDate(c.testDate)}</TableCell>
                      <TableCell className={breaches ? "text-negative" : "text-positive"}>
                        {c.kind === "forecast" ? "Forecast: " : ""}
                        {breaches ? `${breaches} breach${breaches === 1 ? "" : "es"}${c.kind === "forecast" ? " projected" : ""}` : `All ${c.snapshot.results.length} compliant`}
                      </TableCell>
                      <TableCell className="space-x-1.5">
                        {c.kind === "forecast" ? (
                          <span className="rounded-full border px-2 py-0.5 text-xs font-medium">Forward certificate</span>
                        ) : (
                          <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium capitalize", STATUS_STYLE[c.status])}>{c.status}</span>
                        )}
                        {c.lenderStatus === "pending" && <span className="text-xs text-muted-foreground">sent to lender</span>}
                        {c.lenderStatus === "accepted" && <span className="text-xs text-positive">accepted by lender</span>}
                        {c.lenderStatus === "returned" && <span className="text-xs text-negative">returned by lender</span>}
                      </TableCell>
                      <TableCell className="pr-6 tabular-nums text-muted-foreground">{fmtDate(c.preparedAt.slice(0, 10))}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
