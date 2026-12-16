import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { AlertTriangleIcon } from "lucide-react"
import { BrandMark } from "@/components/brand-mark"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { CertificateWorkflow } from "@/components/covenants/certificate-controls"
import { StatusBadge } from "@/components/covenants/status-badge"
import { getWorkspaceData, toCertificate } from "@/lib/data"
import { buildCertificate } from "@/lib/certificates"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { FIELD_LABELS, formatPeriodLabel } from "@/lib/covenants/periods"
import { METRICS } from "@/lib/covenants/metrics"
import { fmtDate, fmtMetric, fmtPct, thresholdText } from "@/lib/covenants/format"
import { FINANCIAL_FIELDS } from "@/lib/covenants/types"
import { makeMoneyFormatters } from "@/lib/format-prefs"
import { canManage, productTitle } from "@/lib/workspace"

export const metadata: Metadata = { title: "Compliance certificate" }

export default async function CertificatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const data = await getWorkspaceData()
  if (!data) redirect("/pending")
  const db = await createSupabaseServerClient()
  if (!db) notFound()
  const [{ data: row }, { data: people }] = await Promise.all([
    db.from("cov_certificates").select("*").eq("id", id).maybeSingle(),
    db.rpc("cov_workspace_people"),
  ])
  if (!row) notFound()
  const cert = toCertificate(row)
  const snap = cert.snapshot
  const money = makeMoneyFormatters({ units: "full" })
  const nameOf = (uid: string | null) => {
    if (!uid) return null
    const p = ((people ?? []) as { user_id: string; full_name: string | null; email: string }[]).find((x) => x.user_id === uid)
    return p ? p.full_name || p.email : "Former member"
  }

  // Have the figures moved since the certificate was prepared?
  let changed = false
  if (cert.status === "draft" || cert.status === "reviewed") {
    const now = await buildCertificate(cert.facilityId, cert.testDate)
    changed = !now || now.fingerprint !== cert.inputsHash
  }
  const breaches = snap.results.filter((r) => r.status === "breach")
  const usedFields = FINANCIAL_FIELDS.filter((f) => snap.periods.some((p) => p.values[f] !== null && p.values[f] !== undefined))

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <Card data-print-hide>
        <CardHeader>
          <CardTitle className="text-sm">
            Status: <span className="capitalize">{cert.status}</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {changed && (
            <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-sm">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-warning" />
              The figures, covenants or cures behind this certificate have changed since it was prepared. Delete or withdraw it and prepare a new one.
            </p>
          )}
          {snap.openIssues > 0 && cert.status !== "approved" && (
            <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-sm">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-warning" />
              When prepared, {snap.openIssues} input period{snap.openIssues === 1 ? " had" : "s had"} unreviewed checks. Review them on the Financial inputs page before approval.
            </p>
          )}
          <CertificateWorkflow id={cert.id} status={cert.status} canApprove={canManage(data.ctx)} changed={changed} />
        </CardContent>
      </Card>

      <article className="mx-auto w-full max-w-4xl space-y-6 rounded-lg border bg-card p-8 print:border-0 print:p-0">
        <header className="flex items-start justify-between gap-4 border-b pb-5">
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Compliance certificate</p>
            <h1 className="font-heading text-2xl font-semibold tracking-tight">{snap.facility.name}</h1>
            <p className="text-sm text-muted-foreground">
              {snap.facility.borrower}
              {snap.facility.lender ? ` to ${snap.facility.lender}` : ""} · Test date {fmtDate(snap.testDate)}
            </p>
          </div>
          <div className="flex items-center gap-2 text-right">
            <div className="text-xs text-muted-foreground">
              <p className="font-medium text-foreground">{productTitle(data.ctx)}</p>
              <p>Prepared {fmtDate(cert.preparedAt.slice(0, 10))}</p>
            </div>
            <BrandMark className="size-9" />
          </div>
        </header>

        {cert.status !== "approved" && (
          <p className="rounded-md border border-dashed px-3 py-2 text-center text-xs uppercase tracking-[0.2em] text-muted-foreground">
            {cert.status === "withdrawn" ? "Withdrawn: not for delivery" : "Draft: not yet approved"}
          </p>
        )}

        <section className="space-y-2">
          <p className="text-sm leading-relaxed">
            We confirm that, as at {fmtDate(snap.testDate)}, the financial covenants of the facility were calculated as set out below
            {breaches.length === 0 ? ", and each was met." : `. ${breaches.length} covenant${breaches.length === 1 ? " was" : "s were"} not met.`}
            {snap.facility.outstanding !== null && ` The amount outstanding under the facility was ${money.fmtCurrency(snap.facility.outstanding)}.`}
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-heading text-lg font-semibold">Covenant results</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 font-medium">Covenant</th>
                <th className="py-2 text-right font-medium">Requirement</th>
                <th className="py-2 text-right font-medium">Result</th>
                <th className="py-2 text-right font-medium">Headroom</th>
                <th className="py-2 pl-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {snap.results.map((r) => (
                <tr key={r.covenantId} data-print-avoid>
                  <td className="py-2">
                    <p className="font-medium">{r.label}</p>
                    {r.clauseReference && <p className="text-xs text-muted-foreground">{r.clauseReference}</p>}
                  </td>
                  <td className="py-2 text-right tabular-nums">{thresholdText(r.metric, r.threshold, money.fmtCurrency)}</td>
                  <td className="py-2 text-right tabular-nums">{fmtMetric(r.metric, r.value, money.fmtCurrency)}</td>
                  <td className="py-2 text-right tabular-nums">{fmtPct(r.headroomPct, 1)}</td>
                  <td className="py-2 pl-4"><StatusBadge status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="space-y-4">
          <h2 className="font-heading text-lg font-semibold">Calculations</h2>
          {snap.results.map((r) => (
            <div key={r.covenantId} className="space-y-1.5 rounded-md border p-3" data-print-avoid>
              <p className="text-sm font-medium">{r.label}</p>
              <p className="text-xs text-muted-foreground">Calculation used: {METRICS[r.metric].formula}.</p>
              {r.definition && <p className="text-xs text-muted-foreground">Definition recorded from the agreement: {r.definition}</p>}
              <table className="w-full text-sm">
                <tbody className="divide-y">
                  {r.components.map((c, i) => (
                    <tr key={i}>
                      <td className="py-1 text-muted-foreground">{c.label}</td>
                      <td className="py-1 text-right tabular-nums">{money.fmtCurrency(c.value)}</td>
                    </tr>
                  ))}
                  <tr className="font-medium">
                    <td className="py-1">Result</td>
                    <td className="py-1 text-right tabular-nums">{fmtMetric(r.metric, r.value, money.fmtCurrency)}</td>
                  </tr>
                </tbody>
              </table>
              {r.notes.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-muted-foreground">
                  {r.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>

        <section className="space-y-2" data-print-avoid>
          <h2 className="font-heading text-lg font-semibold">Figures used</h2>
          <p className="text-xs text-muted-foreground">US dollars. Flows are each period&apos;s own activity; balances are at period end.</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-max text-xs">
              <thead>
                <tr className="border-b">
                  <th className="py-1.5 pr-3 text-left font-medium">Line item</th>
                  {snap.periods.map((p) => (
                    <th key={p.id} className="px-2 py-1.5 text-right font-medium tabular-nums">{formatPeriodLabel(p.periodEnd, p.periodMonths)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {usedFields.map((f) => (
                  <tr key={f}>
                    <td className="py-1 pr-3 text-muted-foreground">{FIELD_LABELS[f]}</td>
                    {snap.periods.map((p) => (
                      <td key={p.id} className="px-2 py-1 text-right tabular-nums">{p.values[f] === null || p.values[f] === undefined ? "" : money.fmtCurrency(p.values[f] as number)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="grid gap-4 border-t pt-5 text-sm sm:grid-cols-3" data-print-avoid>
          {[
            ["Prepared by", nameOf(cert.preparedBy), cert.preparedAt],
            ["Reviewed by", nameOf(cert.reviewedBy), cert.reviewedAt],
            ["Approved by", nameOf(cert.approvedBy), cert.approvedAt],
          ].map(([label, who, when]) => (
            <div key={label as string} className="space-y-1">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
              <p className="font-medium">{(who as string | null) ?? "Pending"}</p>
              <p className="text-xs text-muted-foreground">{when ? fmtDate(String(when).slice(0, 10)) : ""}</p>
            </div>
          ))}
          {cert.reviewedBy && (cert.reviewedBy === cert.preparedBy || cert.reviewedBy === cert.approvedBy) && (
            <p className="text-xs text-muted-foreground sm:col-span-3">
              The same person carried out more than one of these steps, which a single-member workspace allows. With a second member in the workspace, preparation, review and approval are kept apart.
            </p>
          )}
          <div className="space-y-6 sm:col-span-3">
            <p className="text-xs text-muted-foreground">Signed for and on behalf of {snap.preparedFor}</p>
            <div className="grid gap-6 sm:grid-cols-2">
              <div className="border-b pb-1 text-xs text-muted-foreground">Signature</div>
              <div className="border-b pb-1 text-xs text-muted-foreground">Date</div>
            </div>
            <p className="text-sm">
              {snap.signatory.name ?? "Authorised signatory"}
              {snap.signatory.title && <span className="text-muted-foreground">, {snap.signatory.title}</span>}
            </p>
          </div>
        </section>

        <footer className="space-y-2 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
          <p>{snap.disclaimer}</p>
          {cert.note && <p>Note: {cert.note}</p>}
          <p>Reference {cert.id.slice(0, 8).toUpperCase()} · Inputs fingerprint {cert.inputsHash.slice(0, 12)}</p>
        </footer>
      </article>
    </div>
  )
}
