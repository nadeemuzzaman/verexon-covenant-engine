import { LocalTime } from "@/components/local-time"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { SECURITY_EVENT_LABEL, lastDay, type SecurityEvent } from "@/lib/security-events"

const when = (iso: string) => <LocalTime iso={iso} style="short" />

export function SecurityAlerts({ events, error, secretMissing = false }: { events: SecurityEvent[]; error: string | null; secretMissing?: boolean }) {
  const day = lastDay(events)
  const locks = events.filter((e) => e.kind === "sign_in_account").length
  return (
    <Card id="security" data-security-alerts>
      <CardHeader>
        <CardTitle className="text-sm">
          {error
            ? "Security events couldn't be loaded"
            : events.length === 0
              ? "Nothing unusual in the last 7 days"
              : `${day.length} security event${day.length === 1 ? "" : "s"} in the last 24 hours, ${events.length} in 7 days${locks ? `, ${locks} account lock${locks === 1 ? "" : "s"}` : ""}`}
        </CardTitle>
        <CardDescription>
          Recorded when a limit is reached on sign-in, sign-up, emailed links, imports or share links. Only the start of a hashed key is kept, so the same key means the same address or account, but no email or address is stored. A run of locks or refusals from one key points to someone guessing passwords.
        </CardDescription>
      </CardHeader>
      {secretMissing && (
        <CardContent className="text-sm text-negative" data-rate-secret-missing>
          COV_RATE_LIMIT_SECRET isn&apos;t set on this deployment, so per-account sign-in and email limits are off (address limits still apply). Set it to 32 or more random characters in the hosting environment variables and redeploy.
        </CardContent>
      )}
      {error && <CardContent className="text-sm text-negative">{error}</CardContent>}
      {events.length > 0 && (
        <CardContent className="overflow-x-auto p-0 pb-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">When</TableHead>
                <TableHead>What happened</TableHead>
                <TableHead>Key</TableHead>
                <TableHead className="pr-6 text-right">Attempts</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {events.slice(0, 25).map((e, i) => (
                <TableRow key={i}>
                  <TableCell className="pl-6 tabular-nums">{when(e.at)}</TableCell>
                  <TableCell>{SECURITY_EVENT_LABEL[e.kind] ?? e.kind}</TableCell>
                  <TableCell className="font-mono text-xs">{e.keyPrefix}</TableCell>
                  <TableCell className="pr-6 text-right tabular-nums">{e.hits}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      )}
    </Card>
  )
}
