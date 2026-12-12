import type { Metadata } from "next"
import { Card, CardContent } from "@/components/ui/card"
import { PageHeader } from "@/components/shared/page-header"
import { EmptyPanel } from "@/components/shared/empty-panel"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { getActiveContext } from "@/lib/workspace"

export const metadata: Metadata = { title: "Activity" }

const ENTITY: Record<string, string> = {
  cov_borrowers: "Borrower",
  cov_facilities: "Facility",
  cov_covenants: "Covenant",
  cov_financials: "Financial inputs",
  cov_cures: "Cure, waiver or reset",
  cov_certificates: "Certificate",
  cov_workspace_settings: "Workspace settings",
}
const ACTION: Record<string, string> = { insert: "added", update: "changed", delete: "deleted" }

function describeChanges(detail: unknown): string | null {
  if (!detail || typeof detail !== "object") return null
  const keys = Object.keys(detail as Record<string, unknown>).filter((k) => !["updated_at", "issues", "id", "client_id"].includes(k))
  if (keys.length === 0) return null
  const pretty = keys.slice(0, 6).map((k) => {
    const v = (detail as Record<string, { from?: unknown; to?: unknown }>)[k]
    if (v && typeof v === "object" && "from" in v) {
      const f = v.from === null ? "blank" : JSON.stringify(v.from)
      const t = v.to === null ? "blank" : JSON.stringify(v.to)
      return `${k.replace(/_/g, " ")}: ${f} to ${t}`
    }
    return k.replace(/_/g, " ")
  })
  return pretty.join("; ") + (keys.length > 6 ? `; and ${keys.length - 6} more` : "")
}

export default async function Page() {
  const ctx = await getActiveContext()
  const db = await createSupabaseServerClient()
  const { data, error } = db ? await db.from("cov_activity").select("*").order("created_at", { ascending: false }).limit(500) : { data: null, error: null }
  const items = (data ?? []) as Record<string, unknown>[]
  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader
        title="Activity"
        description={`Every change to ${ctx?.clientName ?? "this workspace"}'s facilities, covenants, inputs, cures and certificates, with who made it and what changed. Written by the database itself, so it can't be skipped or edited.`}
      />
      {error ? (
        <EmptyPanel title="The activity log couldn't be read" body={error.message} cta={false} />
      ) : items.length === 0 ? (
        <EmptyPanel title="No activity yet" body="Changes appear here as soon as anything is added or edited." href="/facilities" ctaLabel="Set up a facility" />
      ) : (
        <Card className="py-0">
          <CardContent className="divide-y p-0">
            {items.map((it) => {
              const changes = it.action === "update" ? describeChanges(it.detail) : null
              return (
                <div key={String(it.id)} className="flex flex-col gap-0.5 px-4 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium">
                      {ENTITY[String(it.entity)] ?? String(it.entity)} {ACTION[String(it.action)] ?? String(it.action)}
                      {it.summary ? <span className="font-normal text-muted-foreground">: {String(it.summary)}</span> : null}
                    </p>
                    <time className="text-xs tabular-nums text-muted-foreground" dateTime={String(it.created_at)}>
                      {new Date(String(it.created_at)).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC
                    </time>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {it.actor_email ? `By ${String(it.actor_email)}` : "By the system"}
                    {changes ? `. ${changes}` : ""}
                  </p>
                </div>
              )
            })}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
