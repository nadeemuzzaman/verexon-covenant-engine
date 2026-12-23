"use client"

import { useActionState, useState } from "react"
import { useRouter } from "next/navigation"
import { CheckIcon, Loader2Icon, SendIcon, Trash2Icon, UserXIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useFormSubmit } from "@/hooks/use-form-submit"
import {
  deleteAdjustmentAction,
  deleteDefinitionAction,
  inviteLenderAction,
  lenderDecideAction,
  postCertificateMessageAction,
  respondToInvitationAction,
  revokeLenderAccessAction,
  saveAdjustmentAction,
  saveDefinitionAction,
  submitCertificateAction,
} from "@/app/(dashboard)/release-actions"
import { ADJUSTMENT_HINT, ADJUSTMENT_LABEL, OUTSIDE_OVERALL_CAP_BY_DEFAULT, TEST_DATE_CATEGORIES } from "@/lib/covenants/ebitda-labels"
import { ADJUSTMENT_CATEGORIES, type EbitdaDefinition } from "@/lib/covenants/types"
import { ActionButton } from "./action-button"
import { Field, FormResult, selectCls, textareaCls } from "./form-result"

function Submit({ pending, label, icon }: { pending: boolean; label: string; icon?: React.ReactNode }) {
  return (
    <Button type="submit" disabled={pending}>
      {pending ? <Loader2Icon className="size-4 animate-spin" /> : icon}
      {label}
    </Button>
  )
}

// ---------------------------------------------------------------------------
// F12: agreement EBITDA definition
// ---------------------------------------------------------------------------

export function DefinitionForm({ facilityId, definition }: { facilityId: string; definition?: EbitdaDefinition }) {
  const [state, action, pending] = useActionState(saveDefinitionAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  const p = definition?.id ?? "new"
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="facility_id" value={facilityId} />
      {definition && <input type="hidden" name="id" value={definition.id} />}
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Defined term" htmlFor={`d-name-${p}`} hint="As the agreement names it.">
          <Input id={`d-name-${p}`} name="name" defaultValue={definition?.name ?? "Consolidated EBITDA"} maxLength={120} required />
        </Field>
        <Field label="Clause" htmlFor={`d-clause-${p}`}>
          <Input id={`d-clause-${p}`} name="clause_reference" defaultValue={definition?.clauseReference ?? ""} maxLength={120} placeholder="e.g. Clause 1.1" />
        </Field>
        <Field label="Cash netting cap ($)" htmlFor={`d-net-${p}`} hint="Most cash that may be deducted from debt in net leverage. Blank for no cap.">
          <Input id={`d-net-${p}`} name="cash_netting_cap" inputMode="decimal" defaultValue={definition?.cashNettingCap ?? ""} />
        </Field>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Overall add-back cap (%)" htmlFor={`d-cap-${p}`} hint="Limit on all add-backs together. Blank for no cap.">
          <Input id={`d-cap-${p}`} name="cap_pct" inputMode="decimal" defaultValue={definition?.capPct ?? ""} placeholder="e.g. 20" />
        </Field>
        <Field label="Measured against" htmlFor={`d-basis-${p}`}>
          <select id={`d-basis-${p}`} name="cap_basis" className={selectCls} defaultValue={definition?.capBasis ?? "reported"}>
            <option value="reported">EBITDA before the add-backs</option>
            <option value="adjusted">EBITDA after the add-backs</option>
          </select>
        </Field>
        <Field label="Overall add-back cap ($)" htmlFor={`d-capamt-${p}`} hint="Twelve-month limit. If both are set, the lower applies.">
          <Input id={`d-capamt-${p}`} name="cap_amount" inputMode="decimal" defaultValue={definition?.capAmount ?? ""} />
        </Field>
      </div>
      <Field
        label="EBITDA fixed for quarters before closing (optional)"
        htmlFor={`d-deemed-${p}`}
        hint='One quarter per line, as the agreement fixes it: "2025-03-31, 30" or "2025-03-31, 30, Schedule 9". Each figure replaces that quarter&apos;s EBITDA and its adjustments in every test whose twelve months include it. It is not an add-back, so no cap applies to it.'
      >
        <textarea
          id={`d-deemed-${p}`}
          name="deemed_ebitda"
          rows={3}
          className={textareaCls}
          defaultValue={(definition?.deemedEbitda ?? []).map((d) => `${d.periodEnd}, ${d.amount}${d.reference ? `, ${d.reference}` : ""}`).join("\n")}
          placeholder="2025-03-31, 30, Schedule 9"
        />
      </Field>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Kind of add-back</th>
              <th className="px-3 py-2 text-left font-medium">Treatment</th>
              <th className="px-3 py-2 text-left font-medium">Cap (%)</th>
              <th className="px-3 py-2 text-left font-medium">Cap ($)</th>
              <th className="px-3 py-2 text-left font-medium">Inside overall cap</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {ADJUSTMENT_CATEGORIES.filter((c) => c !== "definitional").map((c) => {
              const r = definition?.categoryRules[c]
              return (
                <tr key={c}>
                  <td className="px-3 py-2">
                    <p>{ADJUSTMENT_LABEL[c]}</p>
                    <p className="text-xs text-muted-foreground">{ADJUSTMENT_HINT[c]}</p>
                  </td>
                  <td className="px-3 py-2">
                    <select name={`rule_${c}`} aria-label={`${ADJUSTMENT_LABEL[c]} treatment`} className={selectCls} defaultValue={r && !r.allowed ? "not_allowed" : "allowed"}>
                      <option value="allowed">Permitted</option>
                      <option value="not_allowed">Not permitted</option>
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    <Input name={`cap_pct_${c}`} aria-label={`${ADJUSTMENT_LABEL[c]} cap in percent`} inputMode="decimal" defaultValue={r?.capPct ?? ""} className="w-24" />
                  </td>
                  <td className="px-3 py-2">
                    <Input name={`cap_amount_${c}`} aria-label={`${ADJUSTMENT_LABEL[c]} cap in dollars`} inputMode="decimal" defaultValue={r?.capAmount ?? ""} className="w-36" />
                  </td>
                  <td className="px-3 py-2">
                    <select
                      name={`in_cap_${c}`}
                      aria-label={`${ADJUSTMENT_LABEL[c]} inside the overall cap`}
                      className={selectCls}
                      defaultValue={(r ? r.countsTowardOverallCap !== false : !(definition === undefined && OUTSIDE_OVERALL_CAP_BY_DEFAULT.has(c))) ? "on" : "off"}
                    >
                      <option value="on">Yes</option>
                      <option value="off">No, uncapped</option>
                    </select>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Category percentage caps are measured against reported EBITDA. The overall cap applies only to the kinds marked inside it; many agreements leave acquired EBITDA and non-cash items outside. Deductions, such as one-off gains, always count in full.</p>
      <Field label="Agreement wording" htmlFor={`d-text-${p}`} hint="Copy the definition from the agreement. Shown on the certificate.">
        <textarea id={`d-text-${p}`} name="definition_text" rows={3} maxLength={4000} className={textareaCls} defaultValue={definition?.text ?? ""} />
      </Field>
      <Submit pending={pending} label={definition ? "Save definition" : "Add definition"} />
      <FormResult state={state} />
    </form>
  )
}

export function DeleteDefinitionButton({ id }: { id: string }) {
  return (
    <ActionButton
      variant="destructive"
      label="Delete definition"
      icon={<Trash2Icon className="size-3.5" />}
      confirm="Delete this definition? Covenants that use it go back to the starting-point calculation."
      action={() => deleteDefinitionAction(id)}
    />
  )
}

// ---------------------------------------------------------------------------
// F12: itemised adjustments on a period
// ---------------------------------------------------------------------------

export function AdjustmentForm({ financialId }: { financialId: string }) {
  const [state, action, pending] = useActionState(saveAdjustmentAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  const [category, setCategory] = useState<(typeof ADJUSTMENT_CATEGORIES)[number]>("restructuring")
  const [basis, setBasis] = useState<"period" | "test_date">("period")
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="financial_id" value={financialId} />
      <div className="grid gap-3 md:grid-cols-[220px_160px_1fr]">
        <Field label="Kind" htmlFor={`a-cat-${financialId}`} hint={ADJUSTMENT_HINT[category]}>
          <select
            id={`a-cat-${financialId}`}
            name="category"
            className={selectCls}
            value={category}
            onChange={(e) => {
              const c = e.target.value as typeof category
              setCategory(c)
              setBasis(TEST_DATE_CATEGORIES.has(c) ? "test_date" : "period")
            }}
          >
            {ADJUSTMENT_CATEGORIES.map((c) => (
              <option key={c} value={c}>{ADJUSTMENT_LABEL[c]}</option>
            ))}
          </select>
        </Field>
        <Field label="Amount ($)" htmlFor={`a-amt-${financialId}`} hint="Negative for a deduction.">
          <Input id={`a-amt-${financialId}`} name="amount" inputMode="decimal" required />
        </Field>
        <Field label="Description" htmlFor={`a-desc-${financialId}`}>
          <Input id={`a-desc-${financialId}`} name="description" maxLength={300} required placeholder="e.g. Closure of the Leeds site" />
        </Field>
      </div>
      <div className="grid gap-3 md:grid-cols-[1fr_1fr]">
        <Field
          label="Counts as"
          htmlFor={`a-basis-${financialId}`}
          hint={basis === "test_date" ? "Counts only at the test on this period's end date, never added to claims made at earlier tests. Enter the figure for the twelve months to this date, net of anything already realised." : "Added into every twelve-month test that includes this period."}
        >
          <select id={`a-basis-${financialId}`} name="basis" className={selectCls} value={basis} onChange={(e) => setBasis(e.target.value as typeof basis)}>
            <option value="period">This period&apos;s own flow</option>
            <option value="test_date">One figure as at this period end (run-rate)</option>
          </select>
        </Field>
        <Field label="Evidence" htmlFor={`a-ev-${financialId}`} hint="Optional: board minute, invoice or ledger reference.">
          <Input id={`a-ev-${financialId}`} name="evidence" maxLength={300} />
        </Field>
      </div>
      <Submit pending={pending} label="Add adjustment" />
      <FormResult state={state} />
    </form>
  )
}

export function DeleteAdjustmentButton({ id }: { id: string }) {
  return <ActionButton variant="ghost" size="xs" label="Remove" icon={<Trash2Icon className="size-3" />} action={() => deleteAdjustmentAction(id)} />
}

// ---------------------------------------------------------------------------
// I08: lender access and submission (borrower side)
// ---------------------------------------------------------------------------

export function LenderInviteForm({ facilityId }: { facilityId: string }) {
  const [state, action, pending] = useActionState(inviteLenderAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="facility_id" value={facilityId} />
      <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <Field label="Lender contact's work email" htmlFor={`l-email-${facilityId}`}>
          <Input id={`l-email-${facilityId}`} name="lender_email" type="email" required maxLength={254} placeholder="name@bank.com" />
        </Field>
        <Field label="Note" htmlFor={`l-note-${facilityId}`}>
          <Input id={`l-note-${facilityId}`} name="note" maxLength={500} placeholder="Optional, shown with the invitation" />
        </Field>
        <Submit pending={pending} label="Invite" />
      </div>
      <FormResult state={state} />
    </form>
  )
}

export function RevokeLenderButton({ id }: { id: string }) {
  return (
    <ActionButton
      variant="ghost"
      size="xs"
      label="End access"
      icon={<UserXIcon className="size-3" />}
      confirm="End this lender's access to the facility? They will no longer see its certificates."
      action={() => revokeLenderAccessAction(id)}
    />
  )
}

export function SubmitCertificateButton({ id, lender }: { id: string; lender: string }) {
  return (
    <ActionButton
      variant="default"
      label="Send to lender"
      icon={<SendIcon className="size-3.5" />}
      confirm={`Send this approved certificate to ${lender}? They will see the results, the figures behind them and the sign-off record.`}
      action={() => submitCertificateAction(id)}
    />
  )
}

export function CertificateMessageForm({ certificateId }: { certificateId: string }) {
  const [state, action, pending] = useActionState(postCertificateMessageAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-2">
      <input type="hidden" name="certificate_id" value={certificateId} />
      <label htmlFor={`m-${certificateId}`} className="sr-only">Message</label>
      <textarea id={`m-${certificateId}`} name="body" rows={2} maxLength={2000} required className={textareaCls} placeholder="Write to the other side. Every message stays on the certificate's record." />
      <Submit pending={pending} label="Add message" />
      <FormResult state={state} />
    </form>
  )
}

// ---------------------------------------------------------------------------
// I08: lender side
// ---------------------------------------------------------------------------

export function InvitationButtons({ id }: { id: string }) {
  const router = useRouter()
  return (
    <div className="flex flex-wrap gap-2">
      <ActionButton
        variant="default"
        label="Accept access"
        icon={<CheckIcon className="size-3.5" />}
        action={async () => {
          const r = await respondToInvitationAction(id, true)
          if (r.ok) router.refresh()
          return r
        }}
      />
      <ActionButton
        label="Decline"
        icon={<XIcon className="size-3.5" />}
        confirm="Decline this invitation? The borrower can invite you again later."
        action={async () => {
          const r = await respondToInvitationAction(id, false)
          if (r.ok) router.refresh()
          return r
        }}
      />
    </div>
  )
}

export function LenderDecisionForm({ certificateId }: { certificateId: string }) {
  const [state, action, pending] = useActionState(lenderDecideAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  const [decision, setDecision] = useState<"accepted" | "returned">("accepted")
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="certificate_id" value={certificateId} />
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className="sr-only">Decision</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="decision" value="accepted" checked={decision === "accepted"} onChange={() => setDecision("accepted")} className="size-4" />
          Accept the certificate
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="decision" value="returned" checked={decision === "returned"} onChange={() => setDecision("returned")} className="size-4" />
          Return it to the borrower
        </label>
      </fieldset>
      <Field label={decision === "returned" ? "Reason (the borrower sees this)" : "Note (optional)"} htmlFor={`ld-${certificateId}`}>
        <textarea id={`ld-${certificateId}`} name="note" rows={2} maxLength={2000} required={decision === "returned"} className={textareaCls} />
      </Field>
      <Submit pending={pending} label={decision === "accepted" ? "Accept" : "Return to borrower"} />
      <FormResult state={state} />
    </form>
  )
}
