"use client"

import { useActionState } from "react"
import { Loader2Icon, Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useFormSubmit } from "@/hooks/use-form-submit"
import { applyForecastAction, deleteScenarioAction, prepareForwardCertificateAction, saveScenarioAction } from "@/app/(dashboard)/release-actions"
import type { Drivers } from "@/lib/covenants/forecast"
import { fmtDate } from "@/lib/covenants/format"
import { ActionButton } from "./action-button"
import { Field, FormResult, selectCls } from "./form-result"

const FIELDS: { key: keyof Drivers; label: string; hint: string }[] = [
  { key: "revenueGrowthPct", label: "Revenue growth per quarter (%)", hint: "Negative for decline." },
  { key: "ebitdaMarginPct", label: "EBITDA margin (%)", hint: "EBITDA as a share of revenue." },
  { key: "capexPctRevenue", label: "Capex (% of revenue)", hint: "" },
  { key: "cashTaxPctEbitda", label: "Cash taxes (% of EBITDA)", hint: "" },
  { key: "interestRatePct", label: "Cash interest rate (% a year)", hint: "Applied to debt outstanding." },
  { key: "pikRatePct", label: "PIK interest (% a year)", hint: "Added to debt each quarter, not paid in cash." },
  { key: "principalPerQuarter", label: "Scheduled principal per quarter ($)", hint: "" },
  { key: "leasePerQuarter", label: "Lease payments per quarter ($)", hint: "" },
  { key: "quarters", label: "Quarters to forecast", hint: "1 to 12." },
]

export function ScenarioForm({ borrowerId, facilityId, drivers }: { borrowerId: string; facilityId: string | null; drivers: Drivers }) {
  const [state, action, pending] = useActionState(saveScenarioAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="borrower_id" value={borrowerId} />
      {facilityId && <input type="hidden" name="facility_id" value={facilityId} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FIELDS.map((f) => (
          <Field key={f.key} label={f.label} htmlFor={`s-${f.key}`} hint={f.hint || undefined}>
            <Input id={`s-${f.key}`} name={f.key} inputMode="decimal" defaultValue={String(drivers[f.key])} required />
          </Field>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Scenario name" htmlFor="s-name">
          <Input id="s-name" name="name" maxLength={80} required placeholder="e.g. Lender downside, loss of the largest customer" />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2Icon className="size-4 animate-spin" />}
          Save and run scenario
        </Button>
      </div>
      <FormResult state={state} />
    </form>
  )
}

export function DeleteScenarioButton({ id, borrowerId, facilityId }: { id: string; borrowerId: string; facilityId: string | null }) {
  return (
    <ActionButton
      variant="ghost"
      size="xs"
      label="Delete scenario"
      icon={<Trash2Icon className="size-3" />}
      confirm="Delete this saved scenario? Forward certificates already prepared from it keep their figures."
      action={() => deleteScenarioAction(id, borrowerId, facilityId)}
    />
  )
}

export function ForwardCertificateForm({ borrowerId, facilityId, scenario, dates }: { borrowerId: string; facilityId: string; scenario: string; dates: string[] }) {
  const [state, action, pending] = useActionState(prepareForwardCertificateAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="borrower_id" value={borrowerId} />
      <input type="hidden" name="facility_id" value={facilityId} />
      <input type="hidden" name="scenario" value={scenario} />
      <div className="grid gap-3 sm:grid-cols-[200px_auto] sm:items-end">
        <Field label="Forecast test date" htmlFor="fc-date">
          <select id="fc-date" name="test_date" className={selectCls} defaultValue={dates[0]}>
            {dates.map((d) => (
              <option key={d} value={d}>{fmtDate(d)}</option>
            ))}
          </select>
        </Field>
        <Button type="submit" disabled={pending || dates.length === 0}>
          {pending && <Loader2Icon className="size-4 animate-spin" />}
          Prepare forward certificate
        </Button>
      </div>
      <FormResult state={state} />
    </form>
  )
}

export function ApplyForecastForm({ borrowerId, scenario, quarters }: { borrowerId: string; scenario: string; quarters: number }) {
  const [state, action, pending] = useActionState(applyForecastAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        if (!window.confirm(`Save these ${quarters} forecast quarters as the borrower's projected periods? Earlier forecast quarters are replaced; projections you entered yourself are kept.`)) {
          e.preventDefault()
          return
        }
        onSubmit(e)
      }}
      className="space-y-3"
    >
      <input type="hidden" name="borrower_id" value={borrowerId} />
      <input type="hidden" name="scenario" value={scenario} />
      <Button type="submit" variant="outline" disabled={pending}>
        {pending && <Loader2Icon className="size-4 animate-spin" />}
        Use as projected periods
      </Button>
      <FormResult state={state} />
    </form>
  )
}
