import Link from "next/link"
import { ChevronRightIcon } from "lucide-react"
import { formatPeriodLabel } from "@/lib/covenants/periods"
import { SOURCE_LABEL, sourceTrail } from "@/lib/covenants/source-rows"
import { figureGrade, periodGrade } from "@/lib/covenants/evidence"
import { weakest } from "@/lib/trust/evidence"
import { EvidenceBadge } from "@/components/covenants/evidence-badge"
import type { Component, FinancialPeriod, TestResult } from "@/lib/covenants/types"

/**
 * The figures behind a covenant result. Each figure read from the inputs opens
 * to the periods it came from, each linked to its input page, so a reviewer can
 * go from the result to the source rows in one click (spec 13.1 item 8).
 */
export function FigureSources({
  components,
  result,
  periods,
  fmt,
}: {
  components: Component[]
  result: Pick<TestResult, "testDate" | "periodIds">
  periods: FinancialPeriod[]
  fmt: (v: number | null) => string
}) {
  return (
    <div className="divide-y text-sm">
      {components.map((comp, i) => {
        const trail = sourceTrail(comp, result, periods)
        const used = periods.filter((p) => result.periodIds.includes(p.id))
        // Read from inputs: the periods' grade. Itemised add-backs and equity cures are
        // entered by a person: stated at best. Anything else is worked out: inference.
        const entered = (!!comp.basis && !comp.field) || /^Equity cure/.test(comp.label)
        const grade = trail ? figureGrade(trail.rows, false) : entered ? weakest(figureGrade(used, false) ?? "stated", "stated") : figureGrade(used, true)
        const line = (
          <>
            <span className="flex items-baseline gap-2 text-muted-foreground">
              {comp.label}
              {grade && <EvidenceBadge grade={grade} />}
            </span>
            <span className="tabular-nums">{fmt(comp.value)}</span>
          </>
        )
        if (!trail) {
          return (
            <div key={i} className="flex items-baseline justify-between gap-3 py-1.5 pl-5">
              {line}
            </div>
          )
        }
        return (
          <details key={i} className="group">
            <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 py-1.5 hover:text-foreground [&::-webkit-details-marker]:hidden" title="Show the input rows behind this figure">
              <span className="flex items-baseline gap-1">
                <ChevronRightIcon aria-hidden className="size-3.5 shrink-0 self-center text-muted-foreground transition-transform group-open:rotate-90" />
                <span className="text-muted-foreground underline decoration-dotted underline-offset-4 group-hover:text-foreground">{comp.label}</span>
                {grade && <EvidenceBadge grade={grade} className="ml-1 self-center" />}
              </span>
              <span className="tabular-nums">{fmt(comp.value)}</span>
            </summary>
            <div className="mb-2 ml-5 rounded-md border">
              <table className="w-full text-xs">
                <caption className="sr-only">Input rows behind {comp.label}</caption>
                <thead>
                  <tr className="text-muted-foreground">
                    <th scope="col" className="px-2 py-1.5 text-left font-medium">Period</th>
                    <th scope="col" className="px-2 py-1.5 text-left font-medium">Source</th>
                    <th scope="col" className="px-2 py-1.5 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {trail.rows.map((r) => (
                    <tr key={r.periodId}>
                      <td className="px-2 py-1.5">
                        <Link href={`/financials/${r.periodId}`} className="underline underline-offset-2 hover:text-foreground">
                          {formatPeriodLabel(r.periodEnd, r.periodMonths)}
                        </Link>
                        {r.isProjection && <span className="text-muted-foreground"> · projected</span>}
                      </td>
                      <td className="px-2 py-1.5 text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          {SOURCE_LABEL[r.source]}
                          {r.reviewed ? " · reviewed" : ""}
                          <EvidenceBadge grade={periodGrade(r)} />
                        </span>
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{r.value === null ? "Blank" : fmt(r.value)}</td>
                    </tr>
                  ))}
                </tbody>
                {trail.basis === "ltm" && trail.rows.length > 1 && (
                  <tfoot>
                    <tr className="border-t font-medium">
                      <td className="px-2 py-1.5" colSpan={2}>Twelve months</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{fmt(trail.total)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </details>
        )
      })}
    </div>
  )
}
