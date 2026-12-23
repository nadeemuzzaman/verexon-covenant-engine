"use client"

import { useActionState, useState } from "react"
import { CheckIcon, CopyIcon, Loader2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { createShareLinkAction, revokeShareLinkAction } from "@/app/(dashboard)/share-actions"
import { SHARE_DAYS } from "@/lib/share-token"
import { ActionButton } from "./action-button"
import { Field, selectCls } from "./form-result"

export function ShareLinkForm({ certificateId }: { certificateId: string }) {
  const [state, action, pending] = useActionState(createShareLinkAction, undefined)
  const [copied, setCopied] = useState(false)
  const url = state?.ok && state.path ? `${typeof window === "undefined" ? "" : window.location.origin}${state.path}` : null
  return (
    <div className="space-y-3">
      <form action={action} className="grid gap-3 md:grid-cols-[1fr_10rem_auto] md:items-end" data-share-form>
        <input type="hidden" name="certificate_id" value={certificateId} />
        <Field label="Who it is for" htmlFor={`sh-label-${certificateId}`} hint="Optional, e.g. lender's credit team. Shown only to you.">
          <Input id={`sh-label-${certificateId}`} name="label" maxLength={120} />
        </Field>
        <Field label="Link works for" htmlFor={`sh-days-${certificateId}`}>
          <select id={`sh-days-${certificateId}`} name="days" defaultValue="30" className={selectCls}>
            {SHARE_DAYS.map((d) => (
              <option key={d} value={d}>{d} days</option>
            ))}
          </select>
        </Field>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2Icon className="size-4 animate-spin" />}
          Create link
        </Button>
      </form>
      {state && !state.ok && <p className="text-sm text-negative" role="alert">{state.message}</p>}
      {url && (
        <div className="space-y-2 rounded-md border border-positive/40 bg-positive/5 p-3" data-share-result>
          <p className="text-sm">{state?.message}</p>
          <div className="flex gap-2">
            <Input readOnly value={url} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="Share link" data-share-url />
            <Button
              type="button"
              variant="outline"
              onClick={async () => {
                await navigator.clipboard?.writeText(url).catch(() => undefined)
                setCopied(true)
              }}
            >
              {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

export function RevokeShareButton({ id }: { id: string }) {
  return <ActionButton variant="ghost" size="xs" label="Revoke" confirm="Revoke this link? Anyone holding it loses access at once." action={() => revokeShareLinkAction(id)} />
}
