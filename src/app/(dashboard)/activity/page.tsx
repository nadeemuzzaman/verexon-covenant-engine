import type { Metadata } from "next"
import { Card, CardContent } from "@/components/ui/card"
import { PageHeader } from "@/components/shared/page-header"
import { EmptyPanel } from "@/components/shared/empty-panel"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { getActiveContext } from "@/lib/workspace"
import { METRICS } from "@/lib/covenants/metrics"
import { fmtDate } from "@/lib/covenants/format"
import type { MetricKey } from "@/lib/covenants/types"
import { LocalTime } from "@/components/local-time"
import Link from "next/link"
import type { ReactNode } from "react"

const PAGE_SIZE = 50

export const metadata: Metadata = { title: "Activity" }

const ENTITY: Record<string, string> = {
  cov_borrowers: "Borrower",
  cov_facilities: "Facility",
  cov_covenants: "Covenant",
  cov_financials: "Financial inputs",
  cov_cures: "Cure, waiver or reset",
  cov_obligations: "Reporting obligation",
  cov_obligation_deliveries: "Reporting delivery",
  cov_certificate_shares: "Certificate share link",
  cov_certificates: "Certificate",
  cov_workspace_settings: "Workspace settings",
  cov_definitions: "EBITDA definition",
  cov_adjustments: "EBITDA adjustment",
  cov_scenarios: "Forecast scenario",
  cov_lender_access: "Lender access",
  cov_certificate_messages: "Certificate message",
  pe_links: "Investor access",
}
const ACTION: Record<string, string> = { insert: "added", update: "changed", delete: "deleted" }
const PE_ACTION: Record<string, string> = { insert: "given", delete: "withdrawn" }

const FIELD_LABEL: Record<string, string> = {
  risk_rating: "risk rating", on_watchlist: "watchlist", watch_reason: "watchlist reason", rated_at: "rated on", rated_by: "rated by",
  reviewed_by: "reviewed by", reviewed_at: "reviewed on", approved_by: "approved by", approved_at: "approved on",
  prepared_by: "prepared by", prepared_at: "prepared on", review_note: "review note", first_test_date: "first test date",
  equity_cure_allowed: "equity cure allowed", max_cures: "cures allowed", cure_type: "cure applied to", no_consecutive_cures: "no consecutive cures", cure_carry_forward: "cure counts in later tests", lease_basis: "lease basis", frequency_changes: "changes of testing frequency", deemed_remedy: "deemed remedied at the next compliant test", annualise_from: "closing date (annualised finance charges)", basis: "counts as", step_downs: "step-downs", watch_buffer_pct: "watch buffer (%)",
  facility_type: "facility type", maturity_date: "maturity date", pik_rate_pct: "payment-in-kind rate", pik_compounding: "payment-in-kind frequency", cert_due_days: "certificate due term", due_days: "due days", first_period_end: "first period end", delivered_on: "delivered on", view_count: "times opened", last_viewed_at: "last opened", revoked_at: "revoked on", expires_at: "expires on", signed_date: "signed date", clause_reference: "clause",
  definition_id: "EBITDA definition", lender_status: "lender decision", lender_note: "lender note", lender_decided_at: "lender decided on",
  lender_decided_by: "lender decided by", submitted_at: "sent to lender on", submitted_by: "sent to lender by", lender_email: "lender email",
  cap_pct: "overall add-back cap (%)", cap_basis: "cap basis", cap_amount: "add-back cap amount", cash_netting_cap: "cash netting cap", deemed_ebitda: "EBITDA fixed before closing",
  category_rules: "add-back rules", is_projection: "projection",
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Turns a stored value into words a reader can check: names for people, dates for timestamps. */
function readable(v: unknown, people: Map<string, string>): ReactNode {
  if (v === null || v === undefined || v === "") return "blank"
  if (typeof v === "boolean") return v ? "yes" : "no"
  if (typeof v === "number") return v.toLocaleString("en-US")
  if (typeof v === "string") {
    if (UUID.test(v)) return people.get(v) ?? "a workspace member"
    if (TIMESTAMP.test(v)) return <LocalTime iso={v} />
    if (DATE.test(v)) return fmtDate(v)
    if (v in METRICS) return METRICS[v as MetricKey].name
    return `"${v.replace(/_/g, " ")}"`
  }
  if (Array.isArray(v)) return v.length === 0 ? "none" : `${v.length} item${v.length === 1 ? "" : "s"}`
  return "updated"
}

function describeChanges(detail: unknown, people: Map<string, string>): ReactNode[] | null {
  if (!detail || typeof detail !== "object") return null
  const keys = Object.keys(detail as Record<string, unknown>).filter((k) => !["updated_at", "issues", "id", "client_id", "fingerprint"].includes(k))
  if (keys.length === 0) return null
  const parts: ReactNode[] = keys.slice(0, 6).map((k, i) => {
    const v = (detail as Record<string, { from?: unknown; to?: unknown }>)[k]
    const label = FIELD_LABEL[k] ?? k.replace(/_/g, " ")
    return (
      <span key={k}>
        {i > 0 ? "; " : ""}
        {v && typeof v === "object" && "from" in v ? (
          <>
            {label}: {readable(v.from, people)} to {readable(v.to, people)}
          </>
        ) : (
          label
        )}
      </span>
    )
  })
  if (keys.length > 6) parts.push(<span key="more">; and {keys.length - 6} more</span>)
  return parts
}

function readableSummary(summary: unknown): string | null {
  if (!summary) return null
  const s = String(summary)
  if (s in METRICS) return METRICS[s as MetricKey].name
  if (DATE.test(s)) return fmtDate(s)
  return s
}

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const sp = await searchParams
  const page = Math.max(1, Math.min(1000, Number.parseInt(sp.page ?? "1", 10) || 1))
  const from = (page - 1) * PAGE_SIZE
  const ctx = await getActiveContext()
  const db = await createSupabaseServerClient()
  const { data, error: queryError, count } = db
    ? await db.from("cov_activity").select("*", { count: "exact" }).order("created_at", { ascending: false }).range(from, from + PAGE_SIZE)
    : { data: null, error: null, count: 0 }
  // Asking past the last page is not an error to show: the page is just empty.
  const pastEnd = (queryError as { code?: string } | null)?.code === "PGRST103"
  const error = pastEnd ? null : queryError
  // One row more than a page is read, so "Older" shows even where no count comes back.
  const rows = (data ?? []) as Record<string, unknown>[]
  const hasMore = rows.length > PAGE_SIZE
  const items = rows.slice(0, PAGE_SIZE)
  const total = typeof count === "number" ? count : null
  // People appear by email: every member who has made a change is in the log itself.
  const people = new Map<string, string>()
  for (const it of items) if (it.actor && it.actor_email) people.set(String(it.actor), String(it.actor_email))
  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader
        title="Activity"
        description={`Every change to ${ctx?.clientName ?? "this workspace"}'s facilities, covenants, inputs, cures and certificates, with who made it and what changed. Written by the database itself, so it can't be skipped or edited.`}
      />
      {error ? (
        <EmptyPanel title="The activity log couldn't be read" body={error.message} cta={false} />
      ) : items.length === 0 && page === 1 ? (
        <EmptyPanel title="No activity yet" body="Changes appear here as soon as anything is added or edited." href="/facilities" ctaLabel="Set up a facility" />
      ) : (
        <Card className="py-0">
          <CardContent className="divide-y p-0">
            {items.map((it) => {
              const changes = it.action === "update" ? describeChanges(it.detail, people) : null
              const summary = readableSummary(it.summary)
              return (
                <div key={String(it.id)} className="flex flex-col gap-0.5 px-4 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium">
                      {ENTITY[String(it.entity)] ?? String(it.entity).replace(/^cov_/, "").replace(/_/g, " ")} {(it.entity === "pe_links" ? PE_ACTION : ACTION)[String(it.action)] ?? String(it.action)}
                      {summary ? <span className="font-normal text-muted-foreground">: {summary}</span> : null}
                    </p>
                    <LocalTime iso={String(it.created_at)} className="text-xs tabular-nums text-muted-foreground" />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {it.actor_email ? `By ${String(it.actor_email)}` : "By the system"}
                    {changes ? <>. {changes}</> : null}
                  </p>
                </div>
              )
            })}
          </CardContent>
        </Card>
      )}
      {!error && (hasMore || page > 1) && (
        <nav aria-label="Activity pages" className="flex items-center justify-between text-sm text-muted-foreground" data-activity-pages>
          <span>
            {items.length === 0 ? `No entries on page ${page}` : `Entries ${from + 1} to ${from + items.length}${total !== null ? ` of ${total.toLocaleString("en-US")}` : ""}`}
          </span>
          <span className="flex gap-3">
            {page > 1 ? <Link className="text-foreground underline-offset-4 hover:underline" href={`/activity?page=${page - 1}`}>Newer</Link> : null}
            {hasMore ? <Link className="text-foreground underline-offset-4 hover:underline" href={`/activity?page=${page + 1}`}>Older</Link> : null}
          </span>
        </nav>
      )}
    </div>
  )
}
