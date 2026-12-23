"use client"

import { useFormSubmit } from "@/hooks/use-form-submit"
import { useActionState, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { CheckCheckIcon, CheckIcon, Loader2Icon, PrinterIcon, Undo2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { deleteDraftCertificateAction, prepareCertificateAction, transitionCertificateAction } from "@/app/(dashboard)/actions"
import type { ActionResult } from "@/lib/actions-util"
import { Field, FormResult, selectCls } from "./form-result"
import { fmtDate } from "@/lib/covenants/format"

export function PrepareCertificateForm({ facilities, preselect }: { facilities: { id: string; name: string; dates: string[]; outstanding?: number | null }[]; preselect?: string }) {
  const [state, action, pending] = useActionState(prepareCertificateAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  const [facility, setFacility] = useState(preselect && facilities.some((f) => f.id === preselect) ? preselect : facilities[0]?.id)
  const dates = facilities.find((f) => f.id === facility)?.dates ?? []
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-3">
      <div className="grid gap-3 md:grid-cols-[1fr_200px_auto] md:items-end">
        <Field label="Facility" htmlFor="cert-fac">
          <select id="cert-fac" name="facility_id" className={selectCls} value={facility} onChange={(e) => setFacility(e.target.value)}>
            {facilities.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Test date" htmlFor="cert-date">
          <select id="cert-date" name="test_date" className={selectCls} key={facility} defaultValue={dates[0]}>
            {dates.length === 0 && <option value="">No test date has full actual figures yet</option>}
            {dates.map((d) => (
              <option key={d} value={d}>{fmtDate(d)}</option>
            ))}
          </select>
        </Field>
        <Button type="submit" disabled={pending || dates.length === 0}>
          {pending && <Loader2Icon className="size-4 animate-spin" />}
          Prepare certificate
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-[200px_1fr]">
        <Field label="Outstanding at the test date ($)" htmlFor="cert-outstanding" hint="Stated on the certificate. Blank states today's balance and says so.">
          <Input
            id="cert-outstanding"
            name="outstanding_at_test_date"
            inputMode="decimal"
            key={`o-${facility}`}
            placeholder={(() => {
              const o = facilities.find((f) => f.id === facility)?.outstanding
              return o === null || o === undefined ? "" : `Today ${o.toLocaleString("en-US")}`
            })()}
          />
        </Field>
        <Field label="Any other Default continuing (optional)" htmlFor="cert-default" hint="Leave blank to confirm that no Default is continuing, apart from any covenant not met. Otherwise describe it and the steps being taken.">
          <Input id="cert-default" name="default_disclosure" maxLength={2000} />
        </Field>
      </div>
      <FormResult state={state} />
    </form>
  )
}

export function CertificateWorkflow({ id, status, canApprove, changed, forecast = false }: { id: string; status: string; canApprove: boolean; changed: boolean; forecast?: boolean }) {
  const [note, setNote] = useState("")
  const [result, setResult] = useState<ActionResult | null>(null)
  const [pending, start] = useTransition()
  const router = useRouter()
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      try {
        const r = await fn()
        setResult(r)
        if (r.ok) router.refresh()
      } catch (e) {
        if (e && typeof e === "object" && "digest" in e && String((e as { digest?: string }).digest).startsWith("NEXT_REDIRECT")) throw e
        setResult({ ok: false, message: e instanceof Error ? e.message : "Something went wrong." })
      }
    })
  return (
    <div className="space-y-3">
      {!forecast && status !== "withdrawn" && status !== "approved" && (
        <Field label="Note for the record (optional)" htmlFor="cw-note">
          <Input id="cw-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="e.g. Agreed to signed management accounts" />
        </Field>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
          <PrinterIcon className="size-3.5" /> Print or save as PDF
        </Button>
        {status === "draft" && !forecast && (
          <Button type="button" size="sm" disabled={pending || changed} onClick={() => run(() => transitionCertificateAction(id, "reviewed", note))}>
            {pending ? <Loader2Icon className="size-3.5 animate-spin" /> : <CheckIcon className="size-3.5" />} Mark as reviewed
          </Button>
        )}
        {status === "reviewed" && canApprove && (
          <Button type="button" size="sm" disabled={pending || changed} onClick={() => run(() => transitionCertificateAction(id, "approved", note))}>
            {pending ? <Loader2Icon className="size-3.5 animate-spin" /> : <CheckCheckIcon className="size-3.5" />} Approve
          </Button>
        )}
        {(status === "reviewed" || (status === "approved" && canApprove)) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => {
              if (window.confirm("Withdraw this certificate? It stays in the record, marked withdrawn, and a new one can be prepared.")) run(() => transitionCertificateAction(id, "withdrawn", note))
            }}
          >
            <Undo2Icon className="size-3.5" /> Withdraw
          </Button>
        )}
        {status === "draft" && (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={pending}
            onClick={() => {
              if (window.confirm("Delete this draft?")) run(() => deleteDraftCertificateAction(id))
            }}
          >
            Delete draft
          </Button>
        )}
      </div>
      {status === "reviewed" && !canApprove && <p className="text-xs text-muted-foreground">The workspace owner approves certificates.</p>}
      {result && <FormResult state={result} />}
    </div>
  )
}
