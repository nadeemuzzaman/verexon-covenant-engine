"use client"

import { useActionState, useState } from "react"
import { Loader2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useFormSubmit } from "@/hooks/use-form-submit"
import { deleteDeliveryAction, deleteObligationAction, recordDeliveryAction, saveObligationAction } from "@/app/(dashboard)/actions"
import type { Obligation } from "@/lib/covenants/obligations"
import { OBLIGATION_PRESETS } from "@/lib/covenants/obligations-labels"
import { FREQUENCY_LABEL } from "@/lib/covenants/engine-labels"
import { ActionButton } from "./action-button"
import { Field, FormResult, selectCls } from "./form-result"

export function ObligationForm({ facilityId, obligation }: { facilityId: string; obligation?: Obligation }) {
  const [state, action, pending] = useActionState(saveObligationAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  const key = obligation?.id ?? `new-${facilityId}`
  const [label, setLabel] = useState(obligation?.label ?? "")
  const [frequency, setFrequency] = useState<string>(obligation?.frequency ?? "quarterly")
  const [dueDays, setDueDays] = useState(obligation ? String(obligation.dueDays) : "")
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="facility_id" value={facilityId} />
      {obligation && <input type="hidden" name="id" value={obligation.id} />}
      {!obligation && (
        <div className="flex flex-wrap gap-2" data-obligation-presets>
          {OBLIGATION_PRESETS.map((p) => (
            <Button
              key={p.label}
              type="button"
              variant="outline"
              size="xs"
              onClick={() => {
                setLabel(p.label)
                setFrequency(p.frequency)
                setDueDays(String(p.dueDays))
              }}
            >
              {p.label}
            </Button>
          ))}
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="What must be delivered" htmlFor={`o-label-${key}`} className="md:col-span-2">
          <Input id={`o-label-${key}`} name="label" maxLength={120} required value={label} onChange={(e) => setLabel(e.target.value)} />
        </Field>
        <Field label="How often" htmlFor={`o-freq-${key}`}>
          <select id={`o-freq-${key}`} name="frequency" className={selectCls} value={frequency} onChange={(e) => setFrequency(e.target.value)}>
            {Object.entries(FREQUENCY_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </Field>
        <Field label="Due (days after period end)" htmlFor={`o-due-${key}`}>
          <Input id={`o-due-${key}`} name="due_days" inputMode="numeric" required value={dueDays} onChange={(e) => setDueDays(e.target.value)} />
        </Field>
        <Field label="First period end" htmlFor={`o-first-${key}`} hint="The first period this applies to, e.g. 31 Mar 2026.">
          <Input id={`o-first-${key}`} name="first_period_end" type="date" required defaultValue={obligation?.firstPeriodEnd} />
        </Field>
        <Field label="Clause" htmlFor={`o-clause-${key}`} hint="Optional, e.g. 21.1(a).">
          <Input id={`o-clause-${key}`} name="clause_reference" maxLength={120} defaultValue={obligation?.clauseReference ?? ""} />
        </Field>
        {obligation && (
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" name="active" defaultChecked={obligation.active} /> Active
          </label>
        )}
      </div>
      <Button type="submit" disabled={pending}>
        {pending && <Loader2Icon className="size-4 animate-spin" />}
        {obligation ? "Save obligation" : "Add obligation"}
      </Button>
      <FormResult state={state} />
    </form>
  )
}

export function DeliveryForm({ obligationId, periodEnd, today }: { obligationId: string; periodEnd: string; today: string }) {
  const [state, action, pending] = useActionState(recordDeliveryAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  return (
    <form ref={formRef} onSubmit={onSubmit} className="flex flex-wrap items-center gap-2" data-delivery-form>
      <input type="hidden" name="obligation_id" value={obligationId} />
      <input type="hidden" name="period_end" value={periodEnd} />
      <label className="sr-only" htmlFor={`dl-${obligationId}-${periodEnd}`}>Delivered on</label>
      <Input id={`dl-${obligationId}-${periodEnd}`} name="delivered_on" type="date" required defaultValue={today} max={today} className="h-7 w-36 text-xs" />
      <Button type="submit" size="xs" variant="outline" disabled={pending}>
        {pending && <Loader2Icon className="size-3 animate-spin" />}
        Mark delivered
      </Button>
      <FormResult state={state} />
    </form>
  )
}

export function UndoDeliveryButton({ id }: { id: string }) {
  return <ActionButton variant="ghost" size="xs" label="Undo" confirm="Remove this delivery record? The item shows as not delivered again." action={() => deleteDeliveryAction(id)} />
}

export function DeleteObligationButton({ id }: { id: string }) {
  return <ActionButton variant="destructive" size="xs" label="Delete obligation" confirm="Delete this obligation and its delivery records? To stop tracking but keep the history, untick Active instead." action={() => deleteObligationAction(id)} />
}
