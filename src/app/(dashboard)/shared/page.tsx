import type { Metadata } from "next"
import { getDisplayCurrency } from "@/lib/display-currency"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { PageHeader } from "@/components/shared/page-header"
import { StatusBadge } from "@/components/covenants/status-badge"
import { InvitationButtons } from "@/components/covenants/release-forms"
import { getActiveContext } from "@/lib/workspace"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { FACILITY_TYPE_LABEL } from "@/lib/facility-labels"
import { fmtDate } from "@/lib/covenants/format"
import { makeMoneyFormatters } from "@/lib/format-prefs"
import type { TestStatus } from "@/lib/covenants/types"

export const metadata: Metadata = { title: "Shared with me" }

type Invitation = { id: string; facility: string; lender: string | null; borrower: string; workspace: string; invited_at: string; invited_by: string | null; note: string | null }
type SharedCert = { id: string; test_date: string; status: string; lender_status: "pending" | "accepted" | "returned" | null; submitted_at: string; lender_decided_at: string | null; results: { label: string; status: TestStatus }[] }
type SharedFacility = { access_id: string; facility_id: string; facility: string; lender: string | null; facility_type: keyof typeof FACILITY_TYPE_LABEL; outstanding: number | null; maturity_date: string | null; borrower: string; workspace: string; since: string | null; certificates: SharedCert[] }

const LENDER_STATUS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "Waiting for your review", variant: "default" },
  accepted: { label: "Accepted", variant: "secondary" },
  returned: { label: "Returned", variant: "destructive" },
}

export default async function SharedPage() {
  const ctx = await getActiveContext()
  if (!ctx) redirect("/pending")
  const db = await createSupabaseServerClient()
  const [inv, ov] = db ? await Promise.all([db.rpc("cov_lender_invitations"), db.rpc("cov_lender_overview")]) : [null, null]
  const invitations = ((inv?.data ?? []) as Invitation[]) ?? []
  const facilities = ((ov?.data ?? []) as SharedFacility[]) ?? []
  const loadError = inv?.error ?? ov?.error
  const money = makeMoneyFormatters({ units: ctx.displayUnits, ...(await getDisplayCurrency()) })
  const waiting = facilities.flatMap((f) => f.certificates.filter((c) => c.lender_status === "pending" && c.status === "approved")).length

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader
        title="Shared with me"
        description="Facilities that borrowers have shared with you as their lender. You see the certificates they send, accept them or return them with a reason, and every step is recorded on both sides."
      />
      {loadError && <p className="text-sm text-negative">Shared facilities couldn&apos;t be loaded: {loadError.message}</p>}

      {invitations.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Invitations</CardTitle>
            <CardDescription>Accept to see the facility and the certificates the borrower sends you.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {invitations.map((i) => (
              <div key={i.id} className="flex flex-wrap items-start justify-between gap-3 rounded-md border p-3">
                <div className="space-y-1 text-sm">
                  <p className="font-medium">{i.facility} <span className="font-normal text-muted-foreground">· {i.borrower}</span></p>
                  <p className="text-xs text-muted-foreground">
                    From {i.workspace}{i.invited_by ? ` (${i.invited_by})` : ""}, {fmtDate(i.invited_at.slice(0, 10))}
                  </p>
                  {i.note && <p className="text-xs">&ldquo;{i.note}&rdquo;</p>}
                </div>
                <InvitationButtons id={i.id} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {facilities.length === 0 && invitations.length === 0 && !loadError && (
        <Card>
          <CardContent className="space-y-2 py-6 text-sm text-muted-foreground">
            <p>Nothing has been shared with you yet.</p>
            <p>When a borrower invites your email ({ctx.profile.email}) to one of their facilities, the invitation appears here. Borrowers invite their lender from the facility page, under Lender access.</p>
          </CardContent>
        </Card>
      )}

      {facilities.length > 0 && (
        <p className="text-sm">
          {facilities.length} shared {facilities.length === 1 ? "facility" : "facilities"}
          {waiting > 0 ? `, ${waiting} certificate${waiting === 1 ? "" : "s"} waiting for your review.` : ", nothing waiting for your review."}
        </p>
      )}

      {facilities.map((f) => (
        <Card key={f.access_id}>
          <CardHeader>
            <CardTitle className="font-heading text-lg">{f.facility}</CardTitle>
            <CardDescription>
              {[f.borrower, FACILITY_TYPE_LABEL[f.facility_type] ?? null, f.outstanding !== null ? `${money.fmtCurrency(f.outstanding)} outstanding` : null, f.maturity_date ? `matures ${fmtDate(f.maturity_date)}` : null, `shared by ${f.workspace}`]
                .filter(Boolean)
                .join(" · ")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {f.certificates.length === 0 ? (
              <p className="text-sm text-muted-foreground">No certificates sent yet.</p>
            ) : (
              <ul className="divide-y rounded-md border text-sm">
                {f.certificates.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
                    <div className="space-y-1">
                      <Link href={`/shared/${c.id}`} className="font-medium underline-offset-2 hover:underline">Certificate for {fmtDate(c.test_date)}</Link>
                      <div className="flex flex-wrap gap-1.5">
                        {c.results.map((r, i) => (
                          <span key={i} className="flex items-center gap-1 text-xs text-muted-foreground">
                            {r.label} <StatusBadge status={r.status} />
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      {c.status === "withdrawn" ? (
                        <Badge variant="outline">Withdrawn by the borrower</Badge>
                      ) : (
                        c.lender_status && <Badge variant={LENDER_STATUS[c.lender_status].variant}>{LENDER_STATUS[c.lender_status].label}</Badge>
                      )}
                      <p className="mt-1">Sent {fmtDate(c.submitted_at.slice(0, 10))}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
