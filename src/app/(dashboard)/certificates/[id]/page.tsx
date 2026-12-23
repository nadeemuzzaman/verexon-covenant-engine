import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { AlertTriangleIcon } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { CertificateWorkflow } from "@/components/covenants/certificate-controls"
import { CertificateDocument } from "@/components/covenants/certificate-document"
import { CertificateMessageForm, SubmitCertificateButton } from "@/components/covenants/release-forms"
import { getWorkspaceData, toCertificate } from "@/lib/data"
import { buildCertificate, statementOf } from "@/lib/certificates"
import { sameCertifiedContent } from "@/lib/certificate-content"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { fmtDate } from "@/lib/covenants/format"
import { canManage, productTitle } from "@/lib/workspace"
import { RevokeShareButton, ShareLinkForm } from "@/components/covenants/share-forms"
import { staleCertificates } from "@/lib/stale-certificates"
import { reissueNote } from "@/lib/stale-compare"

export const metadata: Metadata = { title: "Compliance certificate" }

export default async function CertificatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const data = await getWorkspaceData()
  if (!data) redirect("/pending")
  const db = await createSupabaseServerClient()
  if (!db) notFound()
  const [{ data: row }, { data: people }, { data: messages }] = await Promise.all([
    db.from("cov_certificates").select("*").eq("id", id).maybeSingle(),
    db.rpc("cov_workspace_people"),
    db.from("cov_certificate_messages").select("side, author_email, body, created_at").eq("certificate_id", id).order("created_at"),
  ])
  if (!row) notFound()
  const cert = toCertificate(row)
  const snap = cert.snapshot
  const forecast = cert.kind === "forecast"
  const { data: lenders } = await db.from("cov_lender_access").select("lender_email, status").eq("facility_id", cert.facilityId).eq("status", "active")
  const activeLenders = (lenders ?? []).map((l) => String(l.lender_email))
  const shareable = !forecast && cert.status === "approved"
  const { data: shareRows } = shareable
    ? await db.from("cov_certificate_shares").select("id, label, expires_at, revoked_at, view_count, last_viewed_at, created_at").eq("certificate_id", id).order("created_at", { ascending: false })
    : { data: [] }
  const nowIso = new Date().toISOString()
  const shares = (shareRows ?? []).filter((r) => !r.revoked_at && String(r.expires_at) > nowIso)
  const nameOf = (uid: string | null) => {
    if (!uid) return null
    const p = ((people ?? []) as { user_id: string; full_name: string | null; email: string }[]).find((x) => x.user_id === uid)
    return p ? p.full_name || p.email : "Former member"
  }

  // Have the figures moved since the certificate was prepared?
  let changed = false
  if ((cert.status === "draft" || cert.status === "reviewed") && !forecast) {
    const now = await buildCertificate(cert.facilityId, cert.testDate, undefined, statementOf(cert.snapshot))
    changed = !now || now.fingerprint !== cert.inputsHash || !sameCertifiedContent(snap, now.snapshot)
  }

  // An approved certificate whose results a fresh calculation no longer gives (COV-R3-04).
  const stale = !forecast && cert.status === "approved" ? staleCertificates(data, [cert])[0] : undefined

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <Card data-print-hide>
        <CardHeader>
          <CardTitle className="text-sm">
            {forecast ? "Forward certificate (forecast, stays a draft)" : <>Status: <span className="capitalize">{cert.status}</span></>}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {changed && (
            <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-sm">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-warning" />
              The figures, covenants or cures behind this certificate have changed since it was prepared. Delete or withdraw it and prepare a new one.
            </p>
          )}
          {stale && (
            <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-sm" data-stale-banner>
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-warning" />
              <div className="space-y-1">
                <p>
                  A fresh calculation of the same figures no longer gives the results on this certificate ({stale.lines.map((l) => l.label).join(", ")}). Withdraw it, prepare and approve a new one for {fmtDate(stale.testDate)}
                  {stale.sent ? ", and tell the lender why it was reissued." : "."}
                </p>
                {stale.sent && <p className="text-xs text-muted-foreground">Suggested note: &ldquo;{reissueNote(fmtDate(stale.testDate))}&rdquo;</p>}
              </div>
            </div>
          )}
          {snap.openIssues > 0 && cert.status !== "approved" && (
            <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-sm">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-warning" />
              <span>When prepared, {snap.openIssues} input period{snap.openIssues === 1 ? " had" : "s had"} unreviewed checks. Review them on the Financial inputs page before approval.</span>
            </p>
          )}
          <CertificateWorkflow id={cert.id} status={cert.status} canApprove={canManage(data.ctx)} changed={changed} forecast={forecast} />
          {forecast && <p className="text-xs text-muted-foreground">A forward certificate shows where the covenants are heading on a scenario. It is never approved or sent to a lender. Update the scenario on the Forward headroom page and prepare a new one when the outlook changes.</p>}
        </CardContent>
      </Card>

      {!forecast && data.ctx.perspective === "borrower" && cert.status !== "draft" && cert.status !== "reviewed" && (
        <Card data-print-hide>
          <CardHeader>
            <CardTitle className="text-sm">Lender</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {!cert.submittedAt && cert.status === "approved" && (
              activeLenders.length > 0 ? (
                canManage(data.ctx) ? <SubmitCertificateButton id={cert.id} lender={activeLenders.join(", ")} /> : <p className="text-muted-foreground">The workspace owner sends approved certificates to the lender.</p>
              ) : (
                <p className="text-muted-foreground">
                  No lender has accepted access to this facility yet. <Link href={`/facilities/${cert.facilityId}#lender-access`} className="text-foreground underline underline-offset-2">Invite the lender</Link> to send certificates through the shared workspace.
                </p>
              )
            )}
            {cert.submittedAt && (
              <p>
                Sent to the lender on {fmtDate(cert.submittedAt.slice(0, 10))}.{" "}
                {cert.lenderStatus === "pending" && <span className="text-muted-foreground">Waiting for the lender&apos;s review.</span>}
                {cert.lenderStatus === "accepted" && <span className="font-medium text-positive">Accepted by the lender on {fmtDate((cert.lenderDecidedAt ?? "").slice(0, 10))}.</span>}
                {cert.lenderStatus === "returned" && <span className="font-medium text-negative">Returned by the lender on {fmtDate((cert.lenderDecidedAt ?? "").slice(0, 10))}.</span>}
              </p>
            )}
            {cert.lenderNote && <p className="rounded-md border px-3 py-2"><span className="font-medium">Lender&apos;s note: </span>{cert.lenderNote}</p>}
            {cert.lenderStatus === "returned" && <p className="text-xs text-muted-foreground">Withdraw this certificate, correct the figures and prepare a new one.</p>}
            {cert.submittedAt && (
              <div className="space-y-2">
                <p className="font-medium">Messages</p>
                {(messages ?? []).length === 0 && <p className="text-muted-foreground">No messages yet.</p>}
                <ul className="space-y-2">
                  {(messages ?? []).map((m, i) => (
                    <li key={i} className="rounded-md border px-3 py-2">
                      <p className="text-xs text-muted-foreground">{m.side === "lender" ? "Lender" : "Your team"} · {String(m.author_email ?? "")} · {fmtDate(String(m.created_at).slice(0, 10))}</p>
                      <p className="whitespace-pre-wrap">{String(m.body)}</p>
                    </li>
                  ))}
                </ul>
                <CertificateMessageForm certificateId={cert.id} />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {shareable && (
        <Card data-print-hide data-share-card>
          <CardHeader>
            <CardTitle className="text-sm">Share a read-only link</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              For someone outside this workspace, such as a lender&apos;s credit team or an auditor. The link shows this approved certificate and nothing else, expires on its own and can be revoked at any time. Anyone who has the link can open it, so send it only to the person it is for.
            </p>
            {shares.length > 0 && (
              <ul className="divide-y rounded-md border" data-share-list>
                {shares.map((r) => (
                  <li key={String(r.id)} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span>
                      <span className="font-medium">{r.label ? String(r.label) : "Link"}</span>
                      <span className="text-muted-foreground">
                        {` · expires ${fmtDate(String(r.expires_at).slice(0, 10))} · opened ${Number(r.view_count)} time${Number(r.view_count) === 1 ? "" : "s"}`}
                        {r.last_viewed_at ? `, last ${fmtDate(String(r.last_viewed_at).slice(0, 10))}` : ""}
                      </span>
                    </span>
                    {canManage(data.ctx) && <RevokeShareButton id={String(r.id)} />}
                  </li>
                ))}
              </ul>
            )}
            {canManage(data.ctx) ? <ShareLinkForm certificateId={cert.id} /> : <p className="text-xs text-muted-foreground">Only the workspace owner or an admin can create a link.</p>}
          </CardContent>
        </Card>
      )}

      <CertificateDocument
        cert={cert}
        product={productTitle(data.ctx)}
        signoffs={[
          { label: "Prepared by", who: nameOf(cert.preparedBy), when: cert.preparedAt },
          { label: "Reviewed by", who: nameOf(cert.reviewedBy), when: cert.reviewedAt },
          { label: "Approved by", who: nameOf(cert.approvedBy), when: cert.approvedAt },
        ]}
      />
    </div>
  )
}
