"use client"

import { useState, useTransition } from "react"
import { Loader2Icon, ShieldCheckIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { FormResult } from "@/components/covenants/form-result"
import { LocalTime } from "@/components/local-time"
import { acceptPeCodeAction, previewPeCodeAction, revokePeLinkAction, type CodePreview } from "@/app/(dashboard)/investor-access/actions"
import type { ActionResult } from "@/lib/actions-util"

export type PeLink = { id: string; investor: string; company: string; approvedAt: string; approvedBy: string | null }

export function InvestorAccessClient({ links, canManage, company }: { links: PeLink[]; canManage: boolean; company: string }) {
  const [code, setCode] = useState("")
  const [preview, setPreview] = useState<CodePreview | null>(null)
  const [result, setResult] = useState<ActionResult | null>(null)
  const [pending, start] = useTransition()
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null)

  const check = () =>
    start(async () => {
      setResult(null)
      setPreview(await previewPeCodeAction(code))
    })
  const accept = () =>
    start(async () => {
      const r = await acceptPeCodeAction(code)
      setResult(r)
      if (r.ok) {
        setPreview(null)
        setCode("")
      }
    })
  const revoke = (id: string) =>
    start(async () => {
      setResult(await revokePeLinkAction(id))
      setConfirmRevoke(null)
    })

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Enter an investor&apos;s code</CardTitle>
          <CardDescription>
            {canManage ? "Codes look like PE-XXXX-XXXX-XXXX-XXXX and work once, for 14 days. You see who is asking before anything is shared." : "Only an owner or admin of this company can enter a code or withdraw access."}
          </CardDescription>
        </CardHeader>
        {canManage && (
          <CardContent className="space-y-3">
            <form
              className="flex flex-col gap-2 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault()
                check()
              }}
            >
              <Input
                id="pe-code"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value)
                  setPreview(null)
                }}
                placeholder="PE-XXXX-XXXX-XXXX-XXXX"
                autoComplete="off"
                spellCheck={false}
                maxLength={40}
                className="flex-1 font-mono uppercase"
                aria-label="Investor code"
              />
              <Button type="submit" variant="outline" disabled={pending || !code.trim()}>
                {pending && !preview ? <Loader2Icon className="size-4 animate-spin" /> : null} Check code
              </Button>
            </form>
            {preview && !preview.ok && <FormResult state={{ ok: false, message: preview.message }} />}
            {preview && preview.ok && (
              <div className="space-y-3 rounded-md border p-3 text-sm" data-pe-preview>
                <p>
                  <span className="font-medium">{preview.investorName}</span> asks to see {company}&apos;s approved compliance certificates in PE Command Center. In their portfolio this company is listed as{" "}
                  <span className="font-medium">{preview.companyName}</span>.
                </p>
                <p className="text-muted-foreground">
                  The code expires <LocalTime iso={preview.expiresAt} />. Accepting shares only what is listed under What the investor sees, read-only, until you withdraw it.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" onClick={accept} disabled={pending}>
                    {pending ? <Loader2Icon className="size-4 animate-spin" /> : <ShieldCheckIcon className="size-4" />} Accept and share
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setPreview(null)} disabled={pending}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        )}
      </Card>
      <FormResult state={result} />
      <Card data-pe-links>
        <CardHeader>
          <CardTitle className="text-sm">{links.length === 0 ? "Not shared with any investor" : `Shared with ${links.length} investor${links.length === 1 ? "" : "s"}`}</CardTitle>
          <CardDescription>Withdrawing stops the investor&apos;s access at once. Their copies of what they already saw are theirs.</CardDescription>
        </CardHeader>
        {links.length > 0 && (
          <CardContent className="divide-y p-0 pb-2 text-sm">
            {links.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3">
                <div>
                  <p className="font-medium">{l.investor}</p>
                  <p className="text-xs text-muted-foreground">
                    Listed as {l.company}. Accepted <LocalTime iso={l.approvedAt} />
                    {l.approvedBy ? ` by ${l.approvedBy}` : ""}.
                  </p>
                </div>
                {canManage &&
                  (confirmRevoke === l.id ? (
                    <span className="flex gap-2">
                      <Button type="button" size="sm" variant="destructive" onClick={() => revoke(l.id)} disabled={pending}>
                        Withdraw access
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmRevoke(null)} disabled={pending}>
                        Keep
                      </Button>
                    </span>
                  ) : (
                    <Button type="button" size="sm" variant="outline" onClick={() => setConfirmRevoke(l.id)}>
                      Withdraw
                    </Button>
                  ))}
              </div>
            ))}
          </CardContent>
        )}
      </Card>
    </>
  )
}
