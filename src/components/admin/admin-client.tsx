"use client"

import { useMemo, useState, useTransition } from "react"
import { CheckCircle2Icon, Loader2Icon, PauseCircleIcon, PlayCircleIcon, SearchIcon, ShieldCheckIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PageHeader } from "@/components/shared/page-header"
import { KpiTile } from "@/components/shared/kpi-tile"
import { setRequireApprovalAction, setUserStatusAction } from "@/app/(dashboard)/admin/actions"
import { cn } from "@/lib/utils"

export type AdminUserRow = {
  userId: string
  email: string
  fullName: string | null
  company: string | null
  status: "pending" | "active" | "suspended"
  isPlatformAdmin: boolean
  emailConfirmed: boolean
  createdAt: string
  lastSignIn: string | null
  facilities: number
  covenants: number
}

type Filter = "all" | "pending" | "active" | "suspended" | "unverified"

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pending", label: "Awaiting approval" },
  { id: "active", label: "Active" },
  { id: "suspended", label: "Paused" },
  { id: "unverified", label: "Email not confirmed" },
]

const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "Never")

function StatusBadge({ row }: { row: AdminUserRow }) {
  if (row.status === "suspended") return <Badge variant="outline" className="border-negative/50 text-negative">Paused</Badge>
  if (row.status === "pending") return <Badge variant="outline" className="border-warning/50 text-warning">Awaiting approval</Badge>
  if (!row.emailConfirmed) return <Badge variant="outline" className="text-muted-foreground">Email not confirmed</Badge>
  return <Badge variant="outline" className="border-positive/50 text-positive">Active</Badge>
}

export function AdminClient({
  rows,
  requireApproval,
  currentUserId,
  loadError,
  alerts,
}: {
  rows: AdminUserRow[]
  requireApproval: boolean
  currentUserId: string
  loadError: string | null
  /** Server-rendered security alerts, shown under the page header. */
  alerts?: React.ReactNode
}) {
  const [filter, setFilter] = useState<Filter>("all")
  const [query, setQuery] = useState("")
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [approval, setApproval] = useState(requireApproval)
  const [pending, startTransition] = useTransition()

  const counts = useMemo(
    () => ({
      total: rows.length,
      active: rows.filter((r) => r.status === "active" && r.emailConfirmed).length,
      pending: rows.filter((r) => r.status === "pending").length,
      unverified: rows.filter((r) => !r.emailConfirmed).length,
      withData: rows.filter((r) => r.facilities > 0).length,
    }),
    [rows]
  )

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((r) => {
      if (filter === "unverified" ? r.emailConfirmed : filter !== "all" && r.status !== filter) return false
      if (!q) return true
      return [r.email, r.fullName ?? "", r.company ?? ""].some((v) => v.toLowerCase().includes(q))
    })
  }, [rows, filter, query])

  function changeStatus(row: AdminUserRow, status: AdminUserRow["status"]) {
    setBusyId(row.userId)
    startTransition(async () => {
      const res = await setUserStatusAction(row.userId, status)
      setMessage({ ok: res.ok, text: res.message })
      setBusyId(null)
    })
  }

  function toggleApproval(next: boolean) {
    setApproval(next)
    startTransition(async () => {
      const res = await setRequireApprovalAction(next)
      if (!res.ok) setApproval(!next)
      setMessage({ ok: res.ok, text: res.message })
    })
  }

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 pt-0 md:p-6 md:pt-0">
      <PageHeader
        title="Clients and access"
        description="Everyone who has signed up for a Verexon product (accounts are shared with CFO Suite and M&A War Room where they use the same database). Each company works in its own private workspace; only Verexon platform admins see this page."
      />
      {alerts}

      {loadError && (
        <div role="alert" className="rounded-md border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative">
          The client list couldn&apos;t be loaded: {loadError}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiTile label="Client accounts" value={String(counts.total)} footnote={`${counts.withData} with covenant facilities`} />
        <KpiTile label="Active" value={String(counts.active)} tone={counts.active > 0 ? "positive" : "default"} />
        <KpiTile label="Awaiting approval" value={String(counts.pending)} tone={counts.pending > 0 ? "warning" : "default"} />
        <KpiTile label="Email not confirmed" value={String(counts.unverified)} footnote="They haven't opened the confirmation link yet" />
      </div>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div className="space-y-1">
            <CardTitle className="text-sm">Approve new sign-ups before they get access</CardTitle>
            <CardDescription>
              {approval
                ? "On. New clients confirm their email, then wait on a holding page until you approve them here."
                : "Off. New clients get access as soon as they confirm their email. You can still pause any account below."}
            </CardDescription>
          </div>
          <Switch checked={approval} onCheckedChange={(v) => toggleApproval(Boolean(v))} disabled={pending} aria-label="Require approval for new sign-ups" />
        </CardHeader>
      </Card>

      {message && (
        <div
          role="status"
          className={cn(
            "rounded-md border px-3 py-2 text-sm",
            message.ok
              ? "border-positive/30 bg-positive/10 text-positive"
              : "border-negative/30 bg-negative/10 text-negative"
          )}
        >
          {message.text}
        </div>
      )}

      <Card className="gap-0 py-0">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <Button key={f.id} size="sm" variant={filter === f.id ? "default" : "outline"} onClick={() => setFilter(f.id)}>
                {f.label}
              </Button>
            ))}
          </div>
          <InputGroup className="lg:max-w-xs">
            <InputGroupAddon>
              <SearchIcon className="size-4 text-muted-foreground" />
            </InputGroupAddon>
            <InputGroupInput placeholder="Search name, email or company" value={query} onChange={(e) => setQuery(e.target.value)} />
          </InputGroup>
        </div>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Client</TableHead>
                <TableHead>Company</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead>Last sign-in</TableHead>
                <TableHead className="text-right">Facilities</TableHead>
                <TableHead className="pr-4 text-right">Access</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                    {rows.length === 0 ? "No one has signed up yet. Share the sign-up page with your first client." : "No accounts match this view."}
                  </TableCell>
                </TableRow>
              )}
              {visible.map((r) => {
                const self = r.userId === currentUserId
                const busy = pending && busyId === r.userId
                return (
                  <TableRow key={r.userId}>
                    <TableCell className="pl-4">
                      <div className="flex items-center gap-1.5 font-medium">
                        {r.fullName || "Not given"}
                        {r.isPlatformAdmin && <ShieldCheckIcon className="size-3.5 text-primary" aria-label="Platform admin" />}
                      </div>
                      <div className="text-xs text-muted-foreground">{r.email}</div>
                    </TableCell>
                    <TableCell>{r.company || "Not given"}</TableCell>
                    <TableCell><StatusBadge row={r} /></TableCell>
                    <TableCell className="tabular-nums">{fmtDate(r.createdAt)}</TableCell>
                    <TableCell className="tabular-nums">{fmtDate(r.lastSignIn)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.facilities}
                      <div className="text-xs text-muted-foreground">{r.covenants} covenant{r.covenants === 1 ? "" : "s"}</div>
                    </TableCell>
                    <TableCell className="pr-4 text-right">
                      {self ? (
                        <span className="text-xs text-muted-foreground">You</span>
                      ) : r.status === "pending" ? (
                        <Button size="sm" onClick={() => changeStatus(r, "active")} disabled={pending}>
                          {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : <CheckCircle2Icon className="size-3.5" />} Approve
                        </Button>
                      ) : r.status === "active" ? (
                        <Button size="sm" variant="outline" onClick={() => changeStatus(r, "suspended")} disabled={pending}>
                          {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : <PauseCircleIcon className="size-3.5" />} Pause
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => changeStatus(r, "active")} disabled={pending}>
                          {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : <PlayCircleIcon className="size-3.5" />} Restore
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
