import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { ArrowLeftIcon } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { CertificateDocument } from "@/components/covenants/certificate-document"
import { CertificateMessageForm, LenderDecisionForm } from "@/components/covenants/release-forms"
import { PrintButton } from "@/components/covenants/print-button"
import { getActiveContext } from "@/lib/workspace"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { fmtDate } from "@/lib/covenants/format"
import type { CertificateSnapshot } from "@/lib/data"

export const metadata: Metadata = { title: "Shared certificate" }

type Shared = {
  id: string
  facility_id: string
  test_date: string
  status: "draft" | "reviewed" | "approved" | "withdrawn"
  snapshot: CertificateSnapshot
  approved_at: string | null
  submitted_at: string
  lender_status: "pending" | "accepted" | "returned" | null
  lender_decided_at: string | null
  lender_note: string | null
  messages: { side: "borrower" | "lender"; author: string | null; body: string; at: string }[]
  trail: { action: string; by: string | null; at: string; detail: Record<string, { to?: unknown }> | null }[]
}

function trailLine(t: Shared["trail"][number]): string {
  if (t.action === "insert") return "Prepared"
  const d = t.detail ?? {}
  if (d.lender_status?.to === "pending") return "Sent to the lender"
  if (d.lender_status?.to === "accepted") return "Accepted by the lender"
  if (d.lender_status?.to === "returned") return "Returned by the lender"
  if (d.status?.to === "reviewed") return "Reviewed"
  if (d.status?.to === "approved") return "Approved"
  if (d.status?.to === "withdrawn") return "Withdrawn"
  return "Updated"
}

export default async function SharedCertificatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getActiveContext()
  if (!ctx) redirect("/pending")
  const db = await createSupabaseServerClient()
  if (!db) notFound()
  const { data, error } = await db.rpc("cov_lender_certificate", { p_id: id })
  if (error || !data) notFound()
  const c = data as Shared
  const canDecide = c.status === "approved" && c.lender_status === "pending"

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-2" data-print-hide>
        <Link href="/shared" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <ArrowLeftIcon className="size-3.5" /> Shared with me
        </Link>
        <PrintButton />
      </div>

      <Card data-print-hide>
        <CardHeader>
          <CardTitle className="text-sm">Your review</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {c.status === "withdrawn" && <p className="font-medium">The borrower has withdrawn this certificate. A corrected one may follow.</p>}
          {c.lender_status === "accepted" && <p className="font-medium text-positive">You accepted this certificate on {fmtDate((c.lender_decided_at ?? "").slice(0, 10))}.</p>}
          {c.lender_status === "returned" && <p className="font-medium text-negative">You returned this certificate on {fmtDate((c.lender_decided_at ?? "").slice(0, 10))}.</p>}
          {c.lender_note && <p className="rounded-md border bg-muted/40 px-3 py-2"><span className="font-medium">Your note: </span>{c.lender_note}</p>}
          {canDecide && <LenderDecisionForm certificateId={c.id} />}

          <div className="space-y-2">
            <p className="font-medium">Record</p>
            <ol className="space-y-1 text-xs text-muted-foreground">
              {c.trail.map((t, i) => (
                <li key={i}>{fmtDate(t.at.slice(0, 10))} · {trailLine(t)}{t.by ? ` · ${t.by}` : ""}</li>
              ))}
            </ol>
          </div>

          <div className="space-y-2">
            <p className="font-medium">Messages</p>
            {c.messages.length === 0 && <p className="text-muted-foreground">No messages yet.</p>}
            <ul className="space-y-2">
              {c.messages.map((m, i) => (
                <li key={i} className="rounded-md border px-3 py-2">
                  <p className="text-xs text-muted-foreground">{m.side === "lender" ? "You (lender)" : "Borrower"} · {m.author ?? ""} · {fmtDate(m.at.slice(0, 10))}</p>
                  <p className="whitespace-pre-wrap">{m.body}</p>
                </li>
              ))}
            </ul>
            {c.status !== "withdrawn" && <CertificateMessageForm certificateId={c.id} />}
          </div>
        </CardContent>
      </Card>

      <CertificateDocument
        cert={{ id: c.id, status: c.status, snapshot: c.snapshot, preparedAt: c.submitted_at, note: null, inputsHash: "", kind: "compliance", reviewedBy: null, preparedBy: null, approvedBy: null }}
        product="Verexon Covenant Engine"
        signoffs={[
          { label: "Approved by the borrower", who: c.approved_at ? "Borrower's approver" : null, when: c.approved_at },
          { label: "Sent to the lender", who: "Borrower", when: c.submitted_at },
          { label: "Lender decision", who: c.lender_status === "pending" ? null : c.lender_status === "accepted" ? "Accepted" : "Returned", when: c.lender_decided_at },
        ]}
      />
    </div>
  )
}
