"use client"

import { PIK_COMPOUNDING_LABEL } from "@/lib/covenants/pik-labels"

import { useFormSubmit } from "@/hooks/use-form-submit"
import { fmtDate } from "@/lib/covenants/format"
import { useActionState, useState } from "react"
import { Loader2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { saveBorrowerAction, saveBorrowerRatingAction, saveCovenantAction, saveCureAction, saveFacilityAction } from "@/app/(dashboard)/actions"
import { RISK_RATINGS } from "@/lib/covenants/watchlist-labels"
import { METRIC_LABEL_LIST, METRIC_LABELS, type MetricFormHint } from "@/lib/covenants/metrics-labels"
import type { Covenant, EbitdaDefinition, MetricKey } from "@/lib/covenants/types"
import type { Borrower, Facility } from "@/lib/data"
import { FACILITY_TYPE_LABEL } from "@/lib/facility-labels"
import { Field, FormResult, selectCls, textareaCls } from "./form-result"

function Submit({ pending, label }: { pending: boolean; label: string }) {
  return (
    <Button type="submit" disabled={pending}>
      {pending && <Loader2Icon className="size-4 animate-spin" />}
      {label}
    </Button>
  )
}

export function BorrowerForm({ borrower, onDone }: { borrower?: Borrower; onDone?: () => void }) {
  const [state, action, pending] = useActionState(saveBorrowerAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state, { onSuccess: onDone })
  return (
    <form ref={formRef} onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end">
      {borrower && <input type="hidden" name="id" value={borrower.id} />}
      <Field label="Borrower name" htmlFor="b-name">
        <Input id="b-name" name="name" defaultValue={borrower?.name} maxLength={160} required placeholder="Company legal name" />
      </Field>
      <Field label="Sector" htmlFor="b-sector">
        <Input id="b-sector" name="sector" defaultValue={borrower?.sector ?? ""} maxLength={80} placeholder="Optional" />
      </Field>
      <Submit pending={pending} label={borrower ? "Save" : "Add borrower"} />
      <FormResult state={state} className="sm:col-span-3" />
    </form>
  )
}

/** Lender's grade and watchlist flag for one borrower. The reason is required on the watchlist. */
export function BorrowerRatingForm({ borrower }: { borrower: Borrower }) {
  const [state, action, pending] = useActionState(saveBorrowerRatingAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  const id = borrower.id.slice(0, 8)
  return (
    <form ref={formRef} onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[200px_1fr] sm:items-start">
      <input type="hidden" name="id" value={borrower.id} />
      <Field label="Risk rating" htmlFor={`r-${id}`}>
        <select id={`r-${id}`} name="risk_rating" className={selectCls} defaultValue={borrower.riskRating ?? ""}>
          <option value="">Not rated</option>
          {RISK_RATINGS.map((r) => (
            <option key={r.value} value={r.value}>{r.label}</option>
          ))}
        </select>
      </Field>
      <Field label="Reason (kept with the record)" htmlFor={`w-${id}`} hint="Required when the borrower is on the watchlist.">
        <textarea id={`w-${id}`} name="watch_reason" className={textareaCls} rows={2} maxLength={500} defaultValue={borrower.watchReason ?? ""} />
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="on_watchlist" defaultChecked={borrower.onWatchlist} className="size-4" /> On the watchlist
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Submit pending={pending} label="Save rating" />
        <FormResult state={state} />
      </div>
    </form>
  )
}

export function FacilityForm({ facility, borrowers, perspective }: { facility?: Facility; borrowers: Borrower[]; perspective: "borrower" | "lender" }) {
  const [state, action, pending] = useActionState(saveFacilityAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  const needsBorrower = perspective === "lender" || borrowers.length > 1
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4">
      {facility && <input type="hidden" name="id" value={facility.id} />}
      <div className="grid gap-4 md:grid-cols-2">
        {needsBorrower ? (
          <Field label="Borrower" htmlFor="f-borrower">
            <select id="f-borrower" name="borrower_id" className={selectCls} defaultValue={facility?.borrowerId ?? borrowers[0]?.id ?? ""} required>
              {borrowers.length === 0 && <option value="">Add a borrower first</option>}
              {borrowers.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </Field>
        ) : (
          facility && <input type="hidden" name="borrower_id" value={facility.borrowerId} />
        )}
        <Field label="Facility name" htmlFor="f-name" hint="As it appears in the agreement, e.g. Senior term loan B.">
          <Input id="f-name" name="name" defaultValue={facility?.name} maxLength={160} required />
        </Field>
        <Field label={perspective === "lender" ? "Lender or agent" : "Lender"} htmlFor="f-lender">
          <Input id="f-lender" name="lender" defaultValue={facility?.lender ?? ""} maxLength={160} />
        </Field>
        <Field label="Type" htmlFor="f-type">
          <select id="f-type" name="facility_type" className={selectCls} defaultValue={facility?.facilityType ?? "term_loan"}>
            {Object.entries(FACILITY_TYPE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </Field>
        <Field label="Commitment ($)" htmlFor="f-commitment">
          <Input id="f-commitment" name="commitment" inputMode="decimal" defaultValue={facility?.commitment ?? ""} placeholder="25,000,000" />
        </Field>
        <Field label="Amount outstanding ($)" htmlFor="f-outstanding">
          <Input id="f-outstanding" name="outstanding" inputMode="decimal" defaultValue={facility?.outstanding ?? ""} placeholder="21,500,000" />
        </Field>
        <Field label="Signed" htmlFor="f-signed">
          <Input id="f-signed" name="signed_date" type="date" defaultValue={facility?.signedDate ?? ""} />
        </Field>
        <Field label="Maturity" htmlFor="f-maturity">
          <Input id="f-maturity" name="maturity_date" type="date" defaultValue={facility?.maturityDate ?? ""} />
        </Field>
        <Field label="Compliance certificate due (days after each test date)" htmlFor="f-cert-due" hint="As the agreement sets, often 45 days for a quarter. Leave blank to not track it.">
          <Input id="f-cert-due" name="cert_due_days" inputMode="numeric" defaultValue={facility?.certDueDays ?? ""} placeholder="45" />
        </Field>
        <Field label="Payment-in-kind interest (% a year)" htmlFor="f-pik" hint="Interest added to the amount owed instead of paid in cash. Leave blank if none.">
          <Input id="f-pik" name="pik_rate_pct" inputMode="decimal" defaultValue={facility?.pikRatePct ?? ""} placeholder="e.g. 4" />
        </Field>
        <Field label="Payment-in-kind added" htmlFor="f-pik-comp">
          <select id="f-pik-comp" name="pik_compounding" className={selectCls} defaultValue={facility?.pikCompounding ?? "quarterly"}>
            {Object.entries(PIK_COMPOUNDING_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v.charAt(0).toUpperCase() + v.slice(1)}</option>
            ))}
          </select>
        </Field>
        <Field label="Status" htmlFor="f-status">
          <select id="f-status" name="status" className={selectCls} defaultValue={facility?.status ?? "active"}>
            <option value="active">Active</option>
            <option value="in_default">In default</option>
            <option value="repaid">Repaid (stops testing)</option>
          </select>
        </Field>
        <Field label="Notes" htmlFor="f-notes" className="md:col-span-2">
          <textarea id="f-notes" name="notes" rows={2} maxLength={2000} defaultValue={facility?.notes ?? ""} className={textareaCls} />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <Submit pending={pending} label={facility ? "Save facility" : "Add facility"} />
      </div>
      <FormResult state={state} />
    </form>
  )
}

export function CovenantForm({ facilityId, covenant, defaultBuffer, definitions = [], hints }: { facilityId: string; covenant?: Covenant; defaultBuffer: number; definitions?: EbitdaDefinition[]; hints: Record<MetricKey, MetricFormHint> }) {
  const [state, action, pending] = useActionState(saveCovenantAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  const [metric, setMetric] = useState<MetricKey>(covenant?.metric ?? "net_leverage")
  const [cure, setCure] = useState(covenant?.equityCureAllowed ?? false)
  const def = METRIC_LABELS[metric]
  const hint = hints[metric]
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="facility_id" value={facilityId} />
      {covenant && <input type="hidden" name="id" value={covenant.id} />}
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Covenant" htmlFor="c-metric" className="md:col-span-2">
          <select id="c-metric" name="metric" className={selectCls} value={metric} onChange={(e) => setMetric(e.target.value as MetricKey)}>
            {METRIC_LABEL_LIST.map((m) => (
              <option key={m.key} value={m.key}>{m.name} ({m.operator === "max" ? "maximum" : "minimum"})</option>
            ))}
          </select>
        </Field>
        <Field label={def.kind === "ratio" ? `${def.operator === "max" ? "Maximum" : "Minimum"} (x)` : `${def.operator === "max" ? "Maximum" : "Minimum"} ($)`} htmlFor="c-threshold" hint={`Typical: ${hint.typical}`}>
          <Input id="c-threshold" name="threshold" inputMode="decimal" key={metric} defaultValue={covenant?.metric === metric ? covenant.threshold : def.defaultThreshold} required />
        </Field>
      </div>
      <p className="rounded-md border px-3 py-2 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Calculation (a starting point): </span>
        {hint.formula}. {hint.purpose}
        {hint.usuallyDiffers && <span className="mt-1 block" data-usually-differs>Agreements usually differ: {hint.usuallyDiffers}</span>}
      </p>
      <div className="grid gap-4 md:grid-cols-4">
        <Field label="Name on reports" htmlFor="c-label" hint="Optional. Defaults to the covenant name.">
          <Input id="c-label" name="label" defaultValue={covenant?.label ?? ""} maxLength={120} placeholder={def.name} />
        </Field>
        <Field label="Tested" htmlFor="c-frequency">
          <select id="c-frequency" name="frequency" className={selectCls} defaultValue={covenant?.frequency ?? "quarterly"}>
            <option value="quarterly">Quarterly</option>
            <option value="monthly">Monthly</option>
            <option value="semi_annual">Half-yearly</option>
            <option value="annual">Annually</option>
          </select>
        </Field>
        <Field label="First test date" htmlFor="c-first" hint="A quarter or month end.">
          <Input id="c-first" name="first_test_date" type="date" defaultValue={covenant?.firstTestDate ?? ""} required />
        </Field>
        <Field label="Clause" htmlFor="c-clause">
          <Input id="c-clause" name="clause_reference" defaultValue={covenant?.clauseReference ?? ""} maxLength={120} placeholder="e.g. Clause 22.2(a)" />
        </Field>
      </div>
      {hint.usesEbitda || metric === "net_leverage" ? (
        <Field
          label="EBITDA definition"
          htmlFor="c-ebitda-def"
          hint={definitions.length ? "The agreement's definition decides which add-backs count and how far." : "Add the agreement's EBITDA definition on this page to apply its add-back caps."}
        >
          <select id="c-ebitda-def" name="definition_id" className={selectCls} defaultValue={covenant?.definitionId ?? ""}>
            <option value="">Starting-point calculation (no caps)</option>
            {definitions.map((d) => (
              <option key={d.id} value={d.id}>{d.name}{d.clauseReference ? ` (${d.clauseReference})` : ""}</option>
            ))}
          </select>
        </Field>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Step-downs" htmlFor="c-steps" hint='One per line: the date the new threshold applies from, then the threshold. Example: "2027-06-30, 3.0".'>
          <textarea
            id="c-steps"
            name="step_downs"
            rows={3}
            className={textareaCls}
            defaultValue={(covenant?.stepDowns ?? []).map((s) => `${s.effectiveFrom}, ${s.threshold}`).join("\n")}
          />
        </Field>
        <Field
          label="Changes of testing frequency"
          htmlFor="c-freqchanges"
          hint='Optional. One per line: the first test date under the new frequency, then the frequency. Example: "2026-09-30, quarterly". Earlier test dates stay as they were.'
        >
          <textarea
            id="c-freqchanges"
            name="frequency_changes"
            rows={2}
            className={textareaCls}
            defaultValue={(covenant?.frequencyChanges ?? []).map((c) => `${c.from}, ${c.frequency === "semi_annual" ? "half-yearly" : c.frequency}`).join("\n")}
          />
        </Field>
        <Field label="Definition in the agreement" htmlFor="c-definition" hint="Copy the agreement's wording. Shown next to every result and on the certificate.">
          <textarea id="c-definition" name="definition" rows={3} maxLength={4000} className={textareaCls} defaultValue={covenant?.definition ?? ""} />
        </Field>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Watch buffer (%)" htmlFor="c-buffer" hint={`Blank uses the workspace default (${defaultBuffer}%).`}>
          <Input id="c-buffer" name="watch_buffer_pct" inputMode="decimal" defaultValue={covenant?.watchBufferPct ?? ""} placeholder={String(defaultBuffer)} />
        </Field>
        <div className="space-y-1.5">
          <span className="block text-sm font-medium">Equity cure</span>
          <label className="flex h-9 items-center gap-2 text-sm">
            <input type="checkbox" name="equity_cure_allowed" checked={cure} onChange={(e) => setCure(e.target.checked)} className="size-4 accent-[var(--primary)]" disabled={!hint.curable} />
            {hint.curable ? "The agreement allows equity cures" : "Not applicable to this covenant"}
          </label>
        </div>
        {cure && hint.curable && (
          <Field label="Cures allowed over the life of the facility" htmlFor="c-maxcures">
            <Input id="c-maxcures" name="max_cures" type="number" min={1} max={10} defaultValue={covenant?.maxCures || 2} />
          </Field>
        )}
        {cure && (metric === "net_leverage" || metric === "total_leverage") && (
          <Field
            label="The agreement applies a cure"
            htmlFor="c-curetype"
            hint="As deemed EBITDA, the cure also counts in the next three quarterly tests while the cured quarter is in the twelve months. Applied to debt, it reduces debt for that test only."
          >
            <select id="c-curetype" name="cure_type" className={selectCls} defaultValue={covenant?.cureType ?? "ebitda"}>
              <option value="ebitda">As deemed EBITDA (EBITDA cure)</option>
              <option value="debt">{metric === "net_leverage" ? "To reduce net debt (debt or cash cure)" : "To repay debt (debt cure)"}</option>
            </select>
          </Field>
        )}
        {cure && (metric === "interest_cover" || metric === "dscr" || metric === "fccr") && (
          <Field
            label="A cure counts as EBITDA"
            htmlFor="c-curecarry"
            hint="Most agreements keep a cure as EBITDA of the cured quarter, so it also counts in the next three quarterly tests. Some limit a cash-flow cure to the Relevant Period it cured."
          >
            <select id="c-curecarry" name="cure_carry" className={selectCls} defaultValue={covenant?.cureCarryForward === false ? "own_period" : "carry"}>
              <option value="carry">For the cured quarter, in every test that includes it</option>
              <option value="own_period">For the cured test only</option>
            </select>
          </Field>
        )}
        <div className="space-y-1.5">
          <span className="block text-sm font-medium">Deemed remedy</span>
          <label className="flex min-h-9 items-center gap-2 text-sm">
            <input type="checkbox" id="c-deemedremedy" name="deemed_remedy" defaultChecked={covenant?.deemedRemedy ?? false} className="size-4 accent-[var(--primary)]" />
            A breach is deemed remedied if the covenant is met at the next test date
          </label>
        </div>
        {cure && hint.curable && (
          <div className="space-y-1.5">
            <span className="block text-sm font-medium">Cure restriction</span>
            <label className="flex h-9 items-center gap-2 text-sm">
              <input type="checkbox" name="no_consecutive_cures" defaultChecked={covenant?.noConsecutiveCures ?? false} className="size-4 accent-[var(--primary)]" />
              No cures at consecutive test dates
            </label>
          </div>
        )}
      </div>
      {(metric === "interest_cover" || metric === "dscr" || metric === "fccr") && (
        <div className="grid gap-4 md:grid-cols-3">
          <Field
            label="Closing date (optional)"
            htmlFor="c-annualise"
            hint="For tests in the first year after closing, interest (and for debt service, scheduled principal) since closing is annualised over the time since closing, to the day of the month, instead of summing twelve months that include the old capital structure. For the period in which closing falls, enter only the amounts after closing. Blank uses plain twelve-month sums."
          >
            <Input id="c-annualise" name="annualise_from" type="date" defaultValue={covenant?.annualiseFrom ?? ""} />
          </Field>
          {metric === "fccr" && (
            <Field
              label="Rent and leases in the figures"
              htmlFor="c-leasebasis"
              hint="So rent is counted once. EBITDAR: EBITDA is after rent; rent is added back and counted as a fixed charge. IFRS 16: EBITDA is before lease costs and lease interest is in interest; enter only the principal element as lease payments."
            >
              <select id="c-leasebasis" name="lease_basis" className={selectCls} defaultValue={covenant?.leaseBasis ?? ""}>
                <option value="">Not set: lease payments as entered</option>
                <option value="ebitdar">EBITDA is after rent (EBITDAR, frozen GAAP)</option>
                <option value="ifrs16">EBITDA is before lease costs (IFRS 16)</option>
              </select>
            </Field>
          )}
        </div>
      )}
      {covenant && (
        <label className="flex items-center gap-2 text-sm">
          <input type="hidden" name="active" value={covenant.active ? "on" : "off"} />
          <input
            type="checkbox"
            defaultChecked={covenant.active}
            onChange={(e) => {
              const hidden = e.currentTarget.previousElementSibling as HTMLInputElement
              hidden.value = e.currentTarget.checked ? "on" : "off"
            }}
            className="size-4"
          />
          Active (untick to stop testing without deleting the history)
        </label>
      )}
      <Submit pending={pending} label={covenant ? "Save covenant" : "Add covenant"} />
      <FormResult state={state} />
    </form>
  )
}

export function CureForm({ covenantId, testDates, cureAllowed, today }: { covenantId: string; testDates: string[]; cureAllowed: boolean; today: string }) {
  const [state, action, pending] = useActionState(saveCureAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  const [kind, setKind] = useState(cureAllowed ? "equity_cure" : "waiver")
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="covenant_id" value={covenantId} />
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="Test date" htmlFor={`k-date-${covenantId}`}>
          <select id={`k-date-${covenantId}`} name="test_date" className={selectCls} required defaultValue={[...testDates].reverse().find((d) => d <= today) ?? testDates[0]}>
            {testDates.map((d) => (
              <option key={d} value={d} disabled={kind === "equity_cure" && d > today}>{fmtDate(d)}{d > today ? " (ahead)" : ""}</option>
            ))}
          </select>
        </Field>
        <Field label="Record" htmlFor={`k-kind-${covenantId}`}>
          <select id={`k-kind-${covenantId}`} name="kind" className={selectCls} value={kind} onChange={(e) => setKind(e.target.value)}>
            {cureAllowed && <option value="equity_cure">Equity cure</option>}
            <option value="waiver">Waiver of a breach</option>
            <option value="threshold_reset">Threshold reset for this test</option>
          </select>
        </Field>
        {kind === "equity_cure" && (
          <Field label="Amount injected ($)" htmlFor={`k-amt-${covenantId}`}>
            <Input id={`k-amt-${covenantId}`} name="amount" inputMode="decimal" required />
          </Field>
        )}
        {kind === "threshold_reset" && (
          <Field label="Reset threshold" htmlFor={`k-reset-${covenantId}`}>
            <Input id={`k-reset-${covenantId}`} name="reset_threshold" inputMode="decimal" required />
          </Field>
        )}
        <Field label="Reference" htmlFor={`k-ref-${covenantId}`} hint={kind === "equity_cure" ? "Optional, e.g. cure notice." : "Waiver letter or amendment."}>
          <Input id={`k-ref-${covenantId}`} name="reference" maxLength={200} required={kind !== "equity_cure"} />
        </Field>
      </div>
      <Field label="Note" htmlFor={`k-note-${covenantId}`}>
        <Input id={`k-note-${covenantId}`} name="note" maxLength={1000} />
      </Field>
      <Submit pending={pending} label="Record" />
      <FormResult state={state} />
    </form>
  )
}
