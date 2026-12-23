// Public, read-only view of one approved compliance certificate (P25).
// The token in the address is hashed here and checked by
// cov_shared_certificate(); an unknown, expired or revoked link, or a
// withdrawn certificate, shows the same "not available" page, so the page
// never tells a visitor whether a link once existed.

import type { Metadata } from "next"
import { CertificateDocument } from "@/components/covenants/certificate-document"
import { BrandMark } from "@/components/brand-mark"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { hashShareToken, isShareToken } from "@/lib/share-token"
import { clientIp, rateHit } from "@/lib/rate-limit"
import { fmtDate } from "@/lib/covenants/format"
import { brandTitle, getBranding } from "@/lib/branding"
import type { CertificateSnapshot } from "@/lib/data"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Shared compliance certificate",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
}

type Shared = {
  id: string
  test_date: string
  snapshot: CertificateSnapshot
  prepared_at: string
  reviewed_at: string | null
  approved_at: string | null
  submitted_at: string | null
  note: string | null
  inputs_hash: string
  company: string | null
  expires_at: string
}

export default async function SharedCertificatePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const product = brandTitle(await getBranding())
  let cert: Shared | null = null
  if (isShareToken(token)) {
    const db = await createSupabaseServerClient()
    const allowed = db ? await rateHit(db, "share_view_ip", await clientIp()) : false
    const { data } = db && allowed ? await db.rpc("cov_shared_certificate", { p_hash: hashShareToken(token) }) : { data: null }
    cert = (data as Shared | null) ?? null
  }

  if (!cert) {
    return (
      <main className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center" data-share-unavailable>
        <BrandMark className="size-10" />
        <h1 className="font-heading text-xl font-medium">This link is not available</h1>
        <p className="max-w-md text-sm text-muted-foreground">It may have expired or been revoked, or the certificate was withdrawn. Ask the person who sent it for a new link.</p>
      </main>
    )
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 md:p-8" data-share-view>
      <p className="text-center text-xs text-muted-foreground" data-print-hide>
        Shared by {cert.company ?? "the borrower"} through {product}. Read-only copy of the approved certificate. This link works until {fmtDate(cert.expires_at.slice(0, 10))}.
      </p>
      <CertificateDocument
        cert={{ id: cert.id, status: "approved", snapshot: cert.snapshot, preparedAt: cert.prepared_at, note: cert.note, inputsHash: cert.inputs_hash, kind: "compliance", reviewedBy: null, preparedBy: null, approvedBy: null }}
        product={product}
        signoffs={[
          { label: "Prepared", who: cert.company ? `${cert.company} team` : "Borrower", when: cert.prepared_at },
          { label: "Reviewed", who: cert.reviewed_at ? "Borrower's reviewer" : null, when: cert.reviewed_at },
          { label: "Approved", who: cert.approved_at ? "Borrower's approver" : null, when: cert.approved_at },
        ]}
      />
    </main>
  )
}
