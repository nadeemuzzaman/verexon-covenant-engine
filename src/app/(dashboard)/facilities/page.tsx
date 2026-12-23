import type { Metadata } from "next"
import { getDisplayCurrency } from "@/lib/display-currency"
import Link from "next/link"
import { redirect } from "next/navigation"
import { PlusIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { PageHeader } from "@/components/shared/page-header"
import { EmptyPanel } from "@/components/shared/empty-panel"
import { SampleBadge, StatusBadge } from "@/components/covenants/status-badge"
import { FACILITY_TYPE_LABEL, getWorkspaceData } from "@/lib/data"
import { covenantTitle, fmtDate, fmtMetric, thresholdText } from "@/lib/covenants/format"
import { makeMoneyFormatters } from "@/lib/format-prefs"

export const metadata: Metadata = { title: "Facilities and covenants" }

export default async function FacilitiesPage() {
  const data = await getWorkspaceData()
  if (!data) redirect("/pending")
  const money = makeMoneyFormatters({ units: data.ctx.displayUnits, ...(await getDisplayCurrency()) })
  const lender = data.ctx.perspective === "lender"
  const canAdd = !lender || data.borrowers.length > 0

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader
        title="Facilities and covenants"
        description="Each loan and the financial covenants it carries. Open a facility to add covenants, see the calculation behind every test and record cures or waivers."
        isDemo={data.hasSample}
        actions={
          canAdd ? (
            <Link href="/facilities/new" className={buttonVariants({ size: "sm" })}>
              <PlusIcon className="size-3.5" /> Add facility
            </Link>
          ) : undefined
        }
      />
      {data.facilities.length === 0 ? (
        <EmptyPanel
          title="No facilities yet"
          body={lender && data.borrowers.length === 0 ? "Add a borrower first, then its facilities." : "Add the loan first, then its covenants from the library."}
          href={lender && data.borrowers.length === 0 ? "/borrowers" : "/facilities/new"}
          ctaLabel={lender && data.borrowers.length === 0 ? "Add a borrower" : "Add a facility"}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.facilities.map((f) => {
            const views = data.views.filter((v) => v.facility.id === f.id)
            const borrower = data.borrowers.find((b) => b.id === f.borrowerId)
            return (
              <Card key={f.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <CardTitle className="font-heading text-lg">
                        <Link href={`/facilities/${f.id}`} className="hover:underline">{f.name}</Link>
                      </CardTitle>
                      <CardDescription>
                        {[lender ? borrower?.name : null, f.lender, FACILITY_TYPE_LABEL[f.facilityType]].filter(Boolean).join(" · ")}
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      {f.isSample && <SampleBadge />}
                      {f.status !== "active" && <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{f.status === "repaid" ? "Repaid" : "In default"}</span>}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <dl className="grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">Outstanding</dt>
                      <dd className="font-medium tabular-nums">{money.fmtCurrencyCompact(f.outstanding)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Commitment</dt>
                      <dd className="font-medium tabular-nums">{money.fmtCurrencyCompact(f.commitment)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Matures</dt>
                      <dd className="font-medium tabular-nums">{fmtDate(f.maturityDate)}</dd>
                    </div>
                  </dl>
                  {views.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No covenants yet. <Link href={`/facilities/${f.id}#add-covenant`} className="font-medium text-foreground hover:underline">Add one</Link></p>
                  ) : (
                    <ul className="divide-y rounded-md border">
                      {views.map((v) => (
                        <li key={v.covenant.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                          <Link href={`/facilities/${f.id}#${v.covenant.id}`} className="min-w-0 truncate hover:underline">
                            {covenantTitle(v.covenant)}
                            <span className="ml-2 text-xs text-muted-foreground">{thresholdText(v.covenant.metric, v.current?.threshold ?? v.covenant.threshold, money.fmtCurrencyCompact)}</span>
                          </Link>
                          <span className="flex shrink-0 items-center gap-2">
                            <span className="tabular-nums">{v.current ? fmtMetric(v.covenant.metric, v.current.value, money.fmtCurrencyCompact) : ""}</span>
                            {v.current ? <StatusBadge status={v.current.status} provisional={v.current.provisional} /> : <span className="text-xs text-muted-foreground">{v.covenant.active ? "Not tested yet" : "Inactive"}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
