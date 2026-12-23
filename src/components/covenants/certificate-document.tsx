// The certificate as a document: used by the borrower's certificate page and
// by the lender's shared view, so both sides read exactly the same record.

import { BrandMark } from "@/components/brand-mark"
import { DocStyleControl } from "@/components/covenants/doc-style-control"
import { StatusBadge } from "@/components/covenants/status-badge"
import type { Certificate } from "@/lib/data"
import { FIELD_LABELS, formatPeriodLabel } from "@/lib/covenants/periods"
import { METRICS } from "@/lib/covenants/metrics"
import { ADJUSTMENT_LABEL } from "@/lib/covenants/ebitda"
import { fmtDate, fmtMetric, fmtPct, thresholdText } from "@/lib/covenants/format"
import { FINANCIAL_FIELDS } from "@/lib/covenants/types"
import { makeMoneyFormatters } from "@/lib/format-prefs"

export type Signoff = { label: string; who: string | null; when: string | null }

const DRIVER_LABEL: Record<string, string> = {
  revenueGrowthPct: "Revenue growth per quarter (%)",
  ebitdaMarginPct: "EBITDA margin (%)",
  capexPctRevenue: "Capex as % of revenue",
  cashTaxPctEbitda: "Cash taxes as % of EBITDA",
  interestRatePct: "Cash interest rate on debt (% a year)",
  pikRatePct: "PIK interest added to debt (% a year)",
  principalPerQuarter: "Scheduled principal per quarter ($)",
  leasePerQuarter: "Lease payments per quarter ($)",
  quarters: "Quarters forecast",
}

type Snap = Pick<Certificate, "snapshot">["snapshot"]

/**
 * The confirmation statement of a compliance certificate (COV-12): what was
 * met, what was met only after an equity cure, what was not met and waived,
 * the amount outstanding as at the test date, and whether a Default is
 * continuing, in the order an LMA-style certificate gives them.
 */
export function confirmationStatement(snap: Snap, fmtCurrency: (v: number | null) => string, preparedAt: string): string[] {
  const lines: string[] = []
  const rs = snap.results
  const name = (r: (typeof rs)[number]) => r.label
  const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`)
  const met = rs.filter((r) => r.status === "pass" || r.status === "watch")
  const cured = rs.filter((r) => r.status === "cured")
  const waived = rs.filter((r) => r.status === "waived")
  const breached = rs.filter((r) => r.status === "breach")
  let opening = `We confirm that, as at ${fmtDate(snap.testDate)}, the financial covenants of the facility were calculated as set out below`
  if (!cured.length && !waived.length && !breached.length) opening += ", and each was met."
  else opening += "."
  lines.push(opening)
  if (cured.length || waived.length || breached.length) {
    const parts: string[] = []
    if (met.length) parts.push(`${list(met.map(name))} ${met.length === 1 ? "was" : "were"} met.`)
    for (const r of cured) {
      const c = r.cureApplied
      parts.push(`${name(r)} was met after an equity cure${c?.amount ? ` of ${fmtCurrency(c.amount)}` : ""}${c?.reference ? ` (${c.reference})` : ""}.`)
    }
    for (const r of waived) parts.push(`${name(r)} was not met; the breach was waived by the lenders${r.waiverReference ? ` (${r.waiverReference})` : ""}.`)
    if (breached.length) parts.push(`${list(breached.map(name))} ${breached.length === 1 ? "was" : "were"} not met.`)
    lines.push(parts.join(" "))
  }
  const f = snap.facility
  if (f.outstandingAtTestDate !== undefined && f.outstandingAtTestDate !== null) {
    lines.push(`The amount outstanding under the facility as at ${fmtDate(snap.testDate)} was ${fmtCurrency(f.outstandingAtTestDate)}.`)
  } else if (f.outstanding !== null) {
    lines.push(`The amount outstanding under the facility on ${fmtDate(preparedAt.slice(0, 10))}, when this certificate was prepared, was ${fmtCurrency(f.outstanding)}; the balance as at the test date was not recorded.`)
  }
  const disclosure = snap.defaultDisclosure?.trim() || null
  if (!breached.length && !disclosure) {
    lines.push("We confirm that no Default is continuing.")
  } else {
    const items: string[] = []
    if (breached.length) items.push(`the financial covenant${breached.length === 1 ? "" : "s"} not met above (${list(breached.map(name))})`)
    if (disclosure) items.push(disclosure.replace(/[.\s]+$/, ""))
    lines.push(`The following Default is continuing: ${items.join("; ")}.`)
  }
  return lines
}

export function CertificateDocument({
  cert,
  product,
  signoffs,
}: {
  cert: Pick<Certificate, "id" | "status" | "snapshot" | "preparedAt" | "note" | "inputsHash" | "kind" | "reviewedBy" | "preparedBy" | "approvedBy">
  product: string
  signoffs: Signoff[]
}) {
  const snap = cert.snapshot
  const money = makeMoneyFormatters({ units: "full" })
  const breaches = snap.results.filter((r) => r.status === "breach")
  const usedFields = FINANCIAL_FIELDS.filter((f) => snap.periods.some((p) => p.values[f] !== null && p.values[f] !== undefined))
  const forecast = cert.kind === "forecast"
  const adjustments = snap.periods.flatMap((p) => (p.adjustments ?? []).map((a) => ({ ...a, period: formatPeriodLabel(p.periodEnd, p.periodMonths) })))
  return (
    <>
    <div className="mx-auto mb-3 flex w-full max-w-4xl justify-end print:hidden" data-print-hide>
      <DocStyleControl />
    </div>
    <article data-doc-root data-doc-style="dark" className="dark mx-auto w-full max-w-4xl space-y-6 rounded-[12px] border bg-card p-8 font-document text-[15px] text-foreground print:border-0 print:p-0 [&_table]:font-sans [&_table]:text-[13px]">
        <header className="flex items-start justify-between gap-4 border-b pb-5">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-[2px] text-gold-text">{forecast ? "Forward covenant forecast" : "Compliance certificate"}</p>
            <h1 className="font-document text-[30px] font-medium leading-tight text-text-primary">{snap.facility.name}</h1>
            <p className="text-sm text-muted-foreground">
              {snap.facility.borrower}
              {snap.facility.lender ? ` to ${snap.facility.lender}` : ""} · Test date {fmtDate(snap.testDate)}
            </p>
          </div>
          <div className="flex items-center gap-2 text-right">
            <div className="text-xs text-muted-foreground">
              <p className="font-medium text-foreground">{product}</p>
              <p>Prepared {fmtDate(cert.preparedAt.slice(0, 10))}</p>
            </div>
            <BrandMark className="size-9" />
          </div>
        </header>

        {(cert.status !== "approved" || forecast) && (
          <p className="rounded-md border border-dashed px-3 py-2 text-center text-xs uppercase tracking-[0.2em] text-muted-foreground">
            {cert.status === "withdrawn" ? "Withdrawn: not for delivery" : forecast ? "Forecast: not a compliance certificate" : "Draft: not yet approved"}
          </p>
        )}

        <section className="space-y-2">
          {forecast ? (
            <p className="text-sm leading-relaxed">
              On the scenario set out below, the financial covenants of the facility are projected as follows at {fmtDate(snap.testDate)}
              {breaches.length === 0 ? ", with each met." : `. ${breaches.length} covenant${breaches.length === 1 ? " is" : "s are"} projected not to be met.`} The figures are a forecast, not results.
            </p>
          ) : (
          <div className="space-y-2 text-sm leading-relaxed">
            {confirmationStatement(snap, money.fmtCurrency, cert.preparedAt).map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="font-document text-xl font-medium text-text-primary">Covenant results</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 font-medium">Covenant</th>
                <th className="py-2 text-right font-medium">Requirement</th>
                <th className="py-2 text-right font-medium">Result</th>
                <th className="py-2 text-right font-medium">Headroom</th>
                <th className="py-2 pl-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {snap.results.map((r) => (
                <tr key={r.covenantId} data-print-avoid>
                  <td className="py-2">
                    <p className="font-medium">{r.label}</p>
                    {r.clauseReference && <p className="text-xs text-muted-foreground">{r.clauseReference}</p>}
                  </td>
                  <td className="py-2 text-right tabular-nums">{thresholdText(r.metric, r.threshold, money.fmtCurrency)}</td>
                  <td className="py-2 text-right tabular-nums">{fmtMetric(r.metric, r.value, money.fmtCurrency)}</td>
                  <td className="py-2 text-right tabular-nums">{fmtPct(r.headroomPct, 1)}</td>
                  <td className="py-2 pl-4"><StatusBadge status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="space-y-4">
          <h2 className="font-document text-xl font-medium text-text-primary">Calculations</h2>
          {snap.results.map((r) => (
            <div key={r.covenantId} className="space-y-1.5 rounded-md border p-3" data-print-avoid>
              <p className="text-sm font-medium">{r.label}</p>
              <p className="text-xs text-muted-foreground">Calculation used: {METRICS[r.metric].formula}.</p>
              {r.definition && <p className="text-xs text-muted-foreground">Definition recorded from the agreement: {r.definition}</p>}
              <table className="w-full text-sm">
                <tbody className="divide-y">
                  {r.components.map((c, i) => (
                    <tr key={i}>
                      <td className="py-1 text-muted-foreground">{c.label}</td>
                      <td className="py-1 text-right tabular-nums">{money.fmtCurrency(c.value)}</td>
                    </tr>
                  ))}
                  <tr className="font-medium">
                    <td className="py-1">Result</td>
                    <td className="py-1 text-right tabular-nums">{fmtMetric(r.metric, r.value, money.fmtCurrency)}</td>
                  </tr>
                </tbody>
              </table>
              {r.notes.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-muted-foreground">
                  {r.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>

        {snap.forecast && (
          <section className="space-y-2" data-print-avoid>
            <h2 className="font-document text-xl font-medium text-text-primary">Scenario: {snap.forecast.scenario}</h2>
            <p className="text-xs text-muted-foreground">{snap.forecast.note}</p>
            <table className="w-full text-sm">
              <tbody className="divide-y">
                {Object.entries(snap.forecast.drivers).map(([k, v]) => (
                  <tr key={k}>
                    <td className="py-1 text-muted-foreground">{DRIVER_LABEL[k] ?? k}</td>
                    <td className="py-1 text-right tabular-nums">{k.endsWith("Quarter") ? money.fmtCurrency(v) : v.toLocaleString("en-US")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {adjustments.length > 0 && (
          <section className="space-y-2" data-print-avoid>
            <h2 className="font-document text-xl font-medium text-text-primary">EBITDA adjustments claimed</h2>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-1.5 font-medium">Period</th>
                  <th className="py-1.5 font-medium">Kind</th>
                  <th className="py-1.5 font-medium">Description</th>
                  <th className="py-1.5 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {adjustments.map((a) => (
                  <tr key={a.id}>
                    <td className="py-1 tabular-nums">{a.period}</td>
                    <td className="py-1">{ADJUSTMENT_LABEL[a.category]}{a.basis === "test_date" ? " (as at the period end)" : ""}</td>
                    <td className="py-1">{a.description}{a.evidence ? ` (${a.evidence})` : ""}</td>
                    <td className="py-1 text-right tabular-nums">{money.fmtCurrency(a.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-muted-foreground">Each covenant&apos;s calculation above shows how much of these the agreement&apos;s definition allows.</p>
          </section>
        )}

        <section className="space-y-2" data-print-avoid>
          <h2 className="font-document text-xl font-medium text-text-primary">Figures used</h2>
          <p className="text-xs text-muted-foreground">US dollars. Flows are each period&apos;s own activity; balances are at period end.</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-max text-xs">
              <thead>
                <tr className="border-b">
                  <th className="py-1.5 pr-3 text-left font-medium">Line item</th>
                  {snap.periods.map((p) => (
                    <th key={p.id} className="px-2 py-1.5 text-right font-medium tabular-nums">{formatPeriodLabel(p.periodEnd, p.periodMonths)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {usedFields.map((f) => (
                  <tr key={f}>
                    <td className="py-1 pr-3 text-muted-foreground">{FIELD_LABELS[f]}</td>
                    {snap.periods.map((p) => (
                      <td key={p.id} className="px-2 py-1 text-right tabular-nums">{p.values[f] === null || p.values[f] === undefined ? "" : money.fmtCurrency(p.values[f] as number)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="grid gap-4 border-t pt-5 text-sm sm:grid-cols-3" data-print-avoid>
          {signoffs.map(({ label, who, when }) => (
            <div key={label} className="space-y-1">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
              <p className="font-medium">{who ?? (forecast && label !== "Prepared by" ? "Not applicable" : "Pending")}</p>
              <p className="text-xs text-muted-foreground">{when ? fmtDate(String(when).slice(0, 10)) : ""}</p>
            </div>
          ))}
          {cert.reviewedBy && (cert.reviewedBy === cert.preparedBy || cert.reviewedBy === cert.approvedBy) && (
            <p className="text-xs text-muted-foreground sm:col-span-3">
              The same person carried out more than one of these steps, which a single-member workspace allows. With a second member in the workspace, preparation, review and approval are kept apart.
            </p>
          )}
          {!forecast && (
          <div className="space-y-6 sm:col-span-3">
            <p className="text-xs text-muted-foreground">Signed for and on behalf of {snap.preparedFor}</p>
            <div className="grid gap-6 sm:grid-cols-2">
              <div className="border-b pb-1 text-xs text-muted-foreground">Signature</div>
              <div className="border-b pb-1 text-xs text-muted-foreground">Date</div>
            </div>
            <p className="text-sm">
              {snap.signatory.name ?? "Authorised signatory"}
              {snap.signatory.title && <span className="text-muted-foreground">, {snap.signatory.title}</span>}
            </p>
          </div>
          )}
        </section>

        <footer className="space-y-2 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
          <p>{snap.disclaimer}</p>
          {cert.note && <p>Note: {cert.note}</p>}
          <p>Reference {cert.id.slice(0, 8).toUpperCase()}{cert.inputsHash ? ` · Inputs fingerprint ${cert.inputsHash.slice(0, 12)}` : ""}</p>
        </footer>
    </article>
    </>
  )
}
