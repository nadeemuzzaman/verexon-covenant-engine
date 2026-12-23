"use client"

import { useFormSubmit } from "@/hooks/use-form-submit"
import { useActionState, useState, useTransition } from "react"
import { CheckIcon, DownloadIcon, Loader2Icon, UploadCloudIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { importFromCfoSuiteAction, reviewPeriodAction, savePeriodAction, uploadFinancialsAction } from "@/app/(dashboard)/actions"
import { FIELD_LABELS } from "@/lib/covenants/periods-labels"
import { BALANCE_FIELDS, FLOW_FIELDS, type FinancialField } from "@/lib/covenants/types"
import type { ActionResult } from "@/lib/actions-util"
import { Field, FormResult, selectCls } from "./form-result"

type BorrowerOpt = { id: string; name: string }

function BorrowerSelect({ borrowers, value, id }: { borrowers: BorrowerOpt[]; value?: string; id: string }) {
  if (borrowers.length <= 1) return borrowers[0] ? <input type="hidden" name="borrower_id" value={borrowers[0].id} /> : null
  return (
    <Field label="Borrower" htmlFor={id}>
      <select id={id} name="borrower_id" className={selectCls} defaultValue={value ?? borrowers[0]?.id} required>
        {borrowers.map((b) => (
          <option key={b.id} value={b.id}>{b.name}</option>
        ))}
      </select>
    </Field>
  )
}

export function UploadForm({ borrowers, borrowerId }: { borrowers: BorrowerOpt[]; borrowerId?: string }) {
  const [state, action, pending] = useActionState(uploadFinancialsAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-3">
      <BorrowerSelect borrowers={borrowers} value={borrowerId} id="u-borrower" />
      <Field label="Inputs file" htmlFor="u-file" hint=".xlsx or .csv laid out like the template, up to 5 MB.">
        <Input id="u-file" name="file" type="file" accept=".xlsx,.csv" required />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="replace" className="size-4" /> Replace existing periods with the same dates
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2Icon className="size-4 animate-spin" /> : <UploadCloudIcon className="size-4" />}
          Check and import
        </Button>
        <a href="/api/template" className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-sm hover:bg-muted">
          <DownloadIcon className="size-4" /> Download template
        </a>
      </div>
      <FormResult state={state} />
    </form>
  )
}

export function CfoImportForm({ borrowers, borrowerId, count }: { borrowers: BorrowerOpt[]; borrowerId?: string; count: number }) {
  const [state, action, pending] = useActionState(importFromCfoSuiteAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {count} period{count === 1 ? "" : "s"} of validated statements are in CFO Suite for this workspace. Import them instead of entering the figures twice. Lease payments and EBITDA adjustments aren&apos;t in CFO Suite; add them here if a covenant needs them.
      </p>
      <BorrowerSelect borrowers={borrowers} value={borrowerId} id="cfo-borrower" />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="replace" className="size-4" /> Replace existing periods with the same dates
      </label>
      <Button type="submit" variant="outline" disabled={pending}>
        {pending && <Loader2Icon className="size-4 animate-spin" />}
        Import from CFO Suite
      </Button>
      <FormResult state={state} />
    </form>
  )
}

export type PeriodFormValues = {
  id?: string
  borrowerId?: string
  periodEnd?: string
  periodMonths?: number
  isProjection?: boolean
  values?: Partial<Record<FinancialField, number | null>>
}

export function PeriodForm({ borrowers, initial }: { borrowers: BorrowerOpt[]; initial?: PeriodFormValues }) {
  const [state, action, pending] = useActionState(savePeriodAction, undefined)
  const [formRef, onSubmit] = useFormSubmit(action, state)
  const v = initial?.values ?? {}
  const box = (f: FinancialField) => (
    <Field key={f} label={FIELD_LABELS[f]} htmlFor={`p-${f}`}>
      <Input id={`p-${f}`} name={f} inputMode="decimal" defaultValue={v[f] ?? ""} placeholder="Blank if not known" className="tabular-nums" />
    </Field>
  )
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-5">
      {initial?.id && <input type="hidden" name="id" value={initial.id} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <BorrowerSelect borrowers={borrowers} value={initial?.borrowerId} id="p-borrower" />
        <Field label="Period end" htmlFor="p-end">
          <Input id="p-end" name="period_end" type="date" defaultValue={initial?.periodEnd ?? ""} required />
        </Field>
        <Field label="Length" htmlFor="p-months">
          <select id="p-months" name="period_months" className={selectCls} defaultValue={String(initial?.periodMonths ?? 3)}>
            <option value="1">1 month</option>
            <option value="3">Quarter (3 months)</option>
            <option value="6">Half year (6 months)</option>
            <option value="12">Year (12 months)</option>
          </select>
        </Field>
        <label className="flex items-end gap-2 pb-2 text-sm">
          <input type="checkbox" name="is_projection" defaultChecked={initial?.isProjection} className="size-4" /> Projection
        </label>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">Income and cash flow for the period <span className="font-normal text-muted-foreground">(US dollars, outflows as positive numbers)</span></p>
        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">{FLOW_FIELDS.map(box)}</div>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">Balances at period end</p>
        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">{BALANCE_FIELDS.map(box)}</div>
      </div>
      <Button type="submit" disabled={pending}>
        {pending && <Loader2Icon className="size-4 animate-spin" />}
        Check and save
      </Button>
      <FormResult state={state} />
    </form>
  )
}

export function ReviewForm({ periodId }: { periodId: string }) {
  const [note, setNote] = useState("")
  const [result, setResult] = useState<ActionResult | null>(null)
  const [pending, start] = useTransition()
  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you checked, e.g. agreed to management accounts" maxLength={1000} className="flex-1" />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => start(async () => setResult(await reviewPeriodAction(periodId, note)))}
        >
          {pending ? <Loader2Icon className="size-3.5 animate-spin" /> : <CheckIcon className="size-3.5" />}
          Mark reviewed
        </Button>
      </div>
      {result && <FormResult state={result} />}
    </div>
  )
}
