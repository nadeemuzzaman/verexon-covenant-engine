// Shared builders for the Covenant Engine golden regression cases (audit 23 Dec 2026).
// Converts the plain JSON in each case's input.json into the engine's own types.
// Drop-in location: src/lib/covenants/golden-audit/_lib/build.ts
import type { Adjustment, Covenant, Cure, EbitdaDefinition, FinancialPeriod } from "@/lib/covenants/types"

export type PeriodIn = {
  end: string
  months?: 1 | 3 | 6 | 12
  projection?: boolean
  values: FinancialPeriod["values"]
  adjustments?: Omit<Adjustment, "id" | "periodId">[]
}
export type CaseIn = {
  today: string
  covenant?: Partial<Covenant> & Record<string, unknown>
  definition?: (Partial<EbitdaDefinition> & Record<string, unknown>) | null
  periods: PeriodIn[]
  cures?: Omit<Cure, "id" | "covenantId">[]
}

export function periods(list: PeriodIn[]): FinancialPeriod[] {
  return list.map((p, i) => {
    const id = `g${i}-${p.end}-${p.months ?? 3}${p.projection ? "-proj" : ""}`
    return {
      id,
      borrowerId: "b1",
      periodEnd: p.end,
      periodMonths: p.months ?? 3,
      isProjection: !!p.projection,
      values: p.values,
      source: "manual",
      issues: [],
      reviewedAt: "2026-12-23T00:00:00Z",
      adjustments: (p.adjustments ?? []).map((a, j) => ({ ...a, id: `${id}-a${j}`, periodId: id })),
    }
  })
}

export function definition(d: CaseIn["definition"]): EbitdaDefinition | null {
  if (!d) return null
  return {
    id: "def1", facilityId: "f1", name: "Facility Agreement", clauseReference: "Clause 1.1 (Consolidated EBITDA)", text: null,
    capPct: null, capBasis: "reported", capAmount: null, categoryRules: {}, cashNettingCap: null,
    ...d,
  } as EbitdaDefinition
}

export function covenant(c: CaseIn["covenant"], def?: EbitdaDefinition | null): Covenant {
  return {
    id: "c1", facilityId: "f1", metric: "net_leverage", operator: "max", label: null, threshold: 4, stepDowns: [],
    frequency: "quarterly", firstTestDate: "2025-03-31", watchBufferPct: 10, equityCureAllowed: true, maxCures: 2,
    definition: null, clauseReference: "Clause 22.2", active: true, definitionId: def ? def.id : null, ebitdaDefinition: def ?? null,
    ...(c ?? {}),
  } as Covenant
}

export function cures(list: CaseIn["cures"]): Cure[] {
  return (list ?? []).map((k, i) => ({ id: `k${i}`, covenantId: "c1", ...k }))
}

export const NOT_BREACH = ["pass", "watch", "cured"]
