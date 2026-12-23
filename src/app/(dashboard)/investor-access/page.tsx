import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/shared/page-header"
import { EmptyPanel } from "@/components/shared/empty-panel"
import { InvestorAccessClient, type PeLink } from "@/components/investor-access/investor-access-client"
import { LocalTime } from "@/components/local-time"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { canManage, getActiveContext } from "@/lib/workspace"
import { fmtDate } from "@/lib/covenants/format"
import { NOT_SHARED, SHARED_ITEMS, isMissingFunction } from "@/lib/pe-consent"

export const metadata: Metadata = { title: "Investor access" }

type CertRow = { id: string; test_date: string; approved_at: string | null; snapshot: { facility?: { name?: string } } | null }

export default async function Page() {
  const ctx = await getActiveContext()
  if (!ctx) redirect("/pending")
  const db = await createSupabaseServerClient()
  const [links, certs] = db
    ? await Promise.all([
        db.rpc("cov_pe_links"),
        db.from("cov_certificates").select("id, test_date, approved_at, snapshot").eq("status", "approved").eq("kind", "compliance").order("test_date", { ascending: false }).limit(12),
      ])
    : [{ data: null, error: { message: "not connected" } }, { data: null, error: null }]
  const notReady = isMissingFunction(links.error as { code?: string; message?: string } | null)
  const rows = ((links.data ?? []) as { link_id: string; investor_name: string | null; company_name: string; approved_at: string; approved_by_email: string | null }[]).map(
    (r): PeLink => ({ id: r.link_id, investor: r.investor_name ?? "Investor", company: r.company_name, approvedAt: r.approved_at, approvedBy: r.approved_by_email }),
  )
  const approved = (certs.data ?? []) as CertRow[]
  const manager = canManage(ctx)

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader
        title="Investor access"
        description={`Let a private equity investor that uses PE Command Center see ${ctx.clientName}'s approved compliance certificates, read-only. The investor gives you a one-time code; nothing is shared until an owner or admin accepts it here, and you can withdraw it at any time.`}
      />
      {notReady ? (
        <EmptyPanel
          title="Investor access isn't switched on yet"
          body="It needs a one-time database update on the Verexon platform. Nothing has been shared."
          cta={false}
        />
      ) : links.error ? (
        <EmptyPanel title="Investor access couldn't be read" body={links.error.message} cta={false} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <InvestorAccessClient links={rows} canManage={manager} company={ctx.clientName} />
          </div>
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">What the investor sees</CardTitle>
                <CardDescription>Read-only, through PE Command Center. The investor can&apos;t change anything here.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <ul className="list-disc space-y-1 pl-5">{SHARED_ITEMS.map((s) => <li key={s}>{s}</li>)}</ul>
                <p className="font-medium">Never shared</p>
                <ul className="list-disc space-y-1 pl-5 text-muted-foreground">{NOT_SHARED.map((s) => <li key={s}>{s}</li>)}</ul>
              </CardContent>
            </Card>
            <Card data-approved-certificates>
              <CardHeader>
                <CardTitle className="text-sm">
                  {approved.length === 0 ? "No approved certificates yet" : `${approved.length}${approved.length === 12 ? "+" : ""} approved certificate${approved.length === 1 ? "" : "s"} would be visible`}
                </CardTitle>
                <CardDescription>Only certificates approved in Covenant Engine are shared. Approving a new one makes it visible to every investor you share with.</CardDescription>
              </CardHeader>
              {approved.length > 0 && (
                <CardContent className="divide-y p-0 pb-2 text-sm">
                  {approved.map((c) => (
                    <div key={c.id} className="flex items-baseline justify-between gap-2 px-6 py-2">
                      <span>
                        {c.snapshot?.facility?.name ?? "Facility"} <span className="text-muted-foreground">· {fmtDate(c.test_date)}</span>
                      </span>
                      {c.approved_at ? <LocalTime iso={c.approved_at} className="text-xs text-muted-foreground" /> : null}
                    </div>
                  ))}
                </CardContent>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
