// Reads the workspace's covenant data and runs every test. Uses the signed-in
// user's own database session, so row level security limits every query to
// their workspace (see migration cov_0001).

import { METRICS } from "@/lib/covenants/metrics"
import { cache } from "react"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { getActiveContext, effectiveWatchBuffer, type WorkspaceContext } from "@/lib/workspace"
import { STATUS_RANK, currentTest, nextTestDate, projectedConcern, runCovenant } from "@/lib/covenants/engine"
import { checkAll, requiredFields } from "@/lib/covenants/data-quality"
import type { Adjustment, AdjustmentCategory, CategoryRule, Covenant, Cure, DataIssue, DeemedEbitda, EbitdaDefinition, FinancialField, FrequencyChange, FinancialPeriod, MetricKey, StepDown, TestResult } from "@/lib/covenants/types"
import { ADJUSTMENT_CATEGORIES, FINANCIAL_FIELDS } from "@/lib/covenants/types"

type Row = Record<string, unknown>
const n = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null)
const s = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null)

export type Borrower = {
  id: string
  name: string
  sector: string | null
  isSample: boolean
  /** Lender's internal grade, 1 strong to 5 doubtful (I11). */
  riskRating: number | null
  onWatchlist: boolean
  watchReason: string | null
  ratedAt: string | null
}
import type { FacilityType } from "@/lib/facility-labels"
export { FACILITY_TYPE_LABEL } from "@/lib/facility-labels"
import type { PikCompounding } from "@/lib/covenants/pik"
export type Facility = {
  id: string
  borrowerId: string
  name: string
  lender: string | null
  facilityType: FacilityType
  commitment: number | null
  outstanding: number | null
  signedDate: string | null
  maturityDate: string | null
  status: "active" | "repaid" | "in_default"
  /** Payment-in-kind interest, % a year, added to the amount owed. */
  pikRatePct: number | null
  pikCompounding: PikCompounding
  /** Days after each test date by which the compliance certificate is due. */
  certDueDays: number | null
  notes: string | null
  isSample: boolean
}
export type Certificate = {
  id: string
  facilityId: string
  testDate: string
  status: "draft" | "reviewed" | "approved" | "withdrawn"
  snapshot: CertificateSnapshot
  inputsHash: string
  preparedBy: string | null
  preparedAt: string
  reviewedBy: string | null
  reviewedAt: string | null
  approvedBy: string | null
  approvedAt: string | null
  note: string | null
  kind: "compliance" | "forecast"
  submittedAt: string | null
  lenderStatus: "pending" | "accepted" | "returned" | null
  lenderDecidedAt: string | null
  lenderNote: string | null
}
export type CertificateSnapshot = {
  facility: {
    name: string
    lender: string | null
    borrower: string
    commitment: number | null
    /** The facility's balance when the certificate was prepared. */
    outstanding: number | null
    /**
     * The amount outstanding as at the test date, as the preparer stated it
     * (COV-12). Missing on certificates prepared before this was recorded.
     */
    outstandingAtTestDate?: number | null
  }
  /**
   * Any Default continuing at the date of the certificate, other than a
   * financial covenant not met, as the preparer described it (COV-12). Null:
   * none was disclosed. Missing on certificates prepared before this existed.
   */
  defaultDisclosure?: string | null
  testDate: string
  results: (TestResult & { metric: MetricKey; label: string; clauseReference: string | null; definition: string | null })[]
  periods: { id: string; periodEnd: string; periodMonths: number; isProjection: boolean; source: string; values: Partial<Record<FinancialField, number | null>>; adjustments?: Adjustment[] }[]
  /** Forward certificates only: the scenario the projected periods came from. */
  forecast?: { scenario: string; drivers: Record<string, number>; note: string }
  openIssues: number
  preparedFor: string
  disclaimer: string
  signatory: { name: string | null; title: string | null }
}


export function toBorrower(r: Row): Borrower {
  const rating = r.risk_rating === null || r.risk_rating === undefined ? null : Number(r.risk_rating)
  return {
    id: String(r.id),
    name: String(r.name),
    sector: s(r.sector),
    isSample: Boolean(r.is_sample),
    riskRating: rating !== null && rating >= 1 && rating <= 5 ? rating : null,
    onWatchlist: Boolean(r.on_watchlist),
    watchReason: s(r.watch_reason),
    ratedAt: s(r.rated_at),
  }
}
export function toFacility(r: Row): Facility {
  return {
    id: String(r.id),
    borrowerId: String(r.borrower_id),
    name: String(r.name),
    lender: s(r.lender),
    facilityType: (r.facility_type as FacilityType) ?? "term_loan",
    commitment: n(r.commitment),
    outstanding: n(r.outstanding),
    signedDate: s(r.signed_date),
    maturityDate: s(r.maturity_date),
    status: (r.status as Facility["status"]) ?? "active",
    pikRatePct: n(r.pik_rate_pct),
    pikCompounding: (["monthly", "quarterly", "semi_annual", "annual"].includes(String(r.pik_compounding)) ? r.pik_compounding : "quarterly") as PikCompounding,
    certDueDays: n(r.cert_due_days),
    notes: s(r.notes),
    isSample: Boolean(r.is_sample),
  }
}
export function toCovenant(r: Row): Covenant {
  const steps = Array.isArray(r.step_downs) ? (r.step_downs as Row[]) : []
  return {
    id: String(r.id),
    facilityId: String(r.facility_id),
    metric: r.metric as MetricKey,
    operator: r.operator === "min" ? "min" : "max",
    label: s(r.label),
    threshold: Number(r.threshold),
    stepDowns: steps
      .map((x): StepDown => ({ effectiveFrom: String(x.effective_from ?? x.effectiveFrom ?? ""), threshold: Number(x.threshold) }))
      .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.effectiveFrom) && Number.isFinite(x.threshold)),
    frequency: (r.frequency as Covenant["frequency"]) ?? "quarterly",
    firstTestDate: String(r.first_test_date),
    watchBufferPct: n(r.watch_buffer_pct),
    equityCureAllowed: Boolean(r.equity_cure_allowed),
    maxCures: Number(r.max_cures ?? 0),
    cureType: r.cure_type === "debt" ? "debt" : "ebitda",
    // Present only when set, so certificates prepared before these settings
    // existed keep the same inputs fingerprint (COV-10, COV-27).
    ...(r.no_consecutive_cures === true ? { noConsecutiveCures: true } : {}),
    // COV-R3-06: present only when the cure stays in its own period.
    ...(r.cure_carry_forward === false ? { cureCarryForward: false } : {}),
    // COV-40: present only when the schedule changes frequency.
    ...(frequencyChangesOf(r.frequency_changes).length ? { frequencyChanges: frequencyChangesOf(r.frequency_changes) } : {}),
    // COV-46: present only when the agreement has the provision.
    ...(r.deemed_remedy === true ? { deemedRemedy: true } : {}),
    // COV-39: present only when set.
    ...(r.lease_basis === "ebitdar" || r.lease_basis === "ifrs16" ? { leaseBasis: r.lease_basis } : {}),
    ...(typeof r.annualise_from === "string" && /^\d{4}-\d{2}-\d{2}/.test(r.annualise_from) ? { annualiseFrom: r.annualise_from.slice(0, 10) } : {}),
    definition: s(r.definition),
    clauseReference: s(r.clause_reference),
    active: r.active !== false,
    definitionId: s(r.definition_id),
  }
}
export function toPeriod(r: Row): FinancialPeriod & { reviewNote: string | null; sourceDetail: string | null } {
  const values: Partial<Record<FinancialField, number | null>> = {}
  for (const f of FINANCIAL_FIELDS) values[f] = n(r[f])
  return {
    id: String(r.id),
    borrowerId: String(r.borrower_id),
    periodEnd: String(r.period_end),
    periodMonths: Number(r.period_months) as FinancialPeriod["periodMonths"],
    isProjection: Boolean(r.is_projection),
    values,
    source: (r.source as FinancialPeriod["source"]) ?? "manual",
    issues: Array.isArray(r.issues) ? (r.issues as DataIssue[]) : [],
    reviewedAt: s(r.reviewed_at),
    reviewNote: s(r.review_note),
    sourceDetail: s(r.source_detail),
  }
}
export function toCure(r: Row): Cure {
  return {
    id: String(r.id),
    covenantId: String(r.covenant_id),
    testDate: String(r.test_date),
    kind: r.kind as Cure["kind"],
    amount: n(r.amount),
    resetThreshold: n(r.reset_threshold),
    reference: s(r.reference),
    note: s(r.note),
  }
}
export function toCertificate(r: Row): Certificate {
  return {
    id: String(r.id),
    facilityId: String(r.facility_id),
    testDate: String(r.test_date),
    status: r.status as Certificate["status"],
    snapshot: r.snapshot as CertificateSnapshot,
    inputsHash: String(r.inputs_hash),
    preparedBy: s(r.prepared_by),
    preparedAt: String(r.prepared_at),
    reviewedBy: s(r.reviewed_by),
    reviewedAt: s(r.reviewed_at),
    approvedBy: s(r.approved_by),
    approvedAt: s(r.approved_at),
    note: s(r.note),
    kind: r.kind === "forecast" ? "forecast" : "compliance",
    submittedAt: s(r.submitted_at),
    lenderStatus: (s(r.lender_status) as Certificate["lenderStatus"]) ?? null,
    lenderDecidedAt: s(r.lender_decided_at),
    lenderNote: s(r.lender_note),
  }
}
export function toDefinition(r: Row): EbitdaDefinition {
  const rules: Partial<Record<AdjustmentCategory, CategoryRule>> = {}
  const raw = (r.category_rules && typeof r.category_rules === "object" ? r.category_rules : {}) as Record<string, Row>
  for (const c of ADJUSTMENT_CATEGORIES) {
    const x = raw[c]
    if (!x) continue
    rules[c] = {
      allowed: x.allowed !== false,
      capPct: n(x.cap_pct ?? x.capPct),
      capAmount: n(x.cap_amount ?? x.capAmount),
      ...((x.in_overall_cap ?? x.countsTowardOverallCap) === false ? { countsTowardOverallCap: false } : {}),
    }
  }
  return {
    id: String(r.id),
    facilityId: String(r.facility_id),
    name: String(r.name),
    clauseReference: s(r.clause_reference),
    text: s(r.definition_text),
    capPct: n(r.cap_pct),
    capBasis: r.cap_basis === "adjusted" ? "adjusted" : "reported",
    capAmount: n(r.cap_amount),
    categoryRules: rules,
    cashNettingCap: n(r.cash_netting_cap),
    // COV-42: present only when the agreement fixes pre-closing quarters.
    ...(deemedOf(r.deemed_ebitda).length ? { deemedEbitda: deemedOf(r.deemed_ebitda) } : {}),
  }
}
function frequencyChangesOf(v: unknown): FrequencyChange[] {
  if (!Array.isArray(v)) return []
  const ok = ["monthly", "quarterly", "semi_annual", "annual"]
  return v
    .map((x) => x as Record<string, unknown>)
    .map((x) => ({ from: String(x.from ?? ""), frequency: String(x.frequency ?? "") as FrequencyChange["frequency"] }))
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.from) && ok.includes(x.frequency))
    .sort((a, b) => a.from.localeCompare(b.from))
}

function deemedOf(v: unknown): DeemedEbitda[] {
  if (!Array.isArray(v)) return []
  return v
    .map((x) => x as Record<string, unknown>)
    .map((x) => ({ periodEnd: String(x.period_end ?? x.periodEnd ?? ""), amount: Number(x.amount), reference: typeof x.reference === "string" && x.reference.trim() ? x.reference : null }))
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.periodEnd) && Number.isFinite(x.amount))
    .sort((a, b) => a.periodEnd.localeCompare(b.periodEnd))
}

export function toAdjustment(r: Row): Adjustment {
  return {
    id: String(r.id),
    periodId: String(r.financial_id),
    category: (ADJUSTMENT_CATEGORIES as readonly string[]).includes(String(r.category)) ? (r.category as AdjustmentCategory) : "other",
    amount: Number(r.amount),
    description: String(r.description ?? ""),
    evidence: s(r.evidence),
    ...(r.basis === "test_date" ? { basis: "test_date" as const } : {}),
  }
}

export type CovenantView = {
  covenant: Covenant
  facility: Facility
  borrower: Borrower
  results: TestResult[]
  current: TestResult | null
  next: { date: string; result: TestResult | null }
  projected: TestResult | null
}

export type WorkspaceData = {
  ctx: WorkspaceContext
  today: string
  connected: boolean
  loadError: string | null
  borrowers: Borrower[]
  facilities: Facility[]
  covenants: Covenant[]
  periods: (FinancialPeriod & { reviewNote: string | null; sourceDetail: string | null })[]
  cures: Cure[]
  definitions: EbitdaDefinition[]
  adjustments: Adjustment[]
  views: CovenantView[]
  /** Current data issues per period (recomputed on read, so they follow covenant changes). */
  issues: Map<string, DataIssue[]>
  hasSample: boolean
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

// Period-wide warnings recorded at CFO Suite import, mapped to the figures they
// put in doubt. Any other warning without a field applies to the whole period.
const ISSUE_FIELDS: Record<string, string[]> = {
  cfo_no_cash_flow: ["capex", "scheduled_principal"],
  cfo_ytd_unconfirmed: ["revenue", "ebitda", "ebitda_addbacks", "interest_expense", "scheduled_principal", "lease_payments", "taxes_paid", "capex"],
  cfo_balance_sheet_difference: ["cash", "total_debt", "current_assets", "current_liabilities", "total_equity", "intangible_assets"],
}

/** Everything a page needs, with every covenant tested. Cached for one request. */
export const getWorkspaceData = cache(async (): Promise<WorkspaceData | null> => {
  const ctx = await getActiveContext()
  if (!ctx) return null
  const supabase = await createSupabaseServerClient()
  const today = todayIso()
  const empty: WorkspaceData = {
    ctx, today, connected: false, loadError: null, borrowers: [], facilities: [], covenants: [], periods: [], cures: [], definitions: [], adjustments: [], views: [], issues: new Map(), hasSample: false,
  }
  if (!supabase) return empty

  const [b, f, c, p, k, d, a] = await Promise.all([
    supabase.from("cov_borrowers").select("*").order("name"),
    supabase.from("cov_facilities").select("*").order("created_at"),
    supabase.from("cov_covenants").select("*").order("created_at"),
    supabase.from("cov_financials").select("*").order("period_end"),
    supabase.from("cov_cures").select("*").order("test_date"),
    supabase.from("cov_definitions").select("*").order("created_at"),
    supabase.from("cov_adjustments").select("*").order("created_at"),
  ])
  const err = b.error ?? f.error ?? c.error ?? p.error ?? k.error ?? d.error ?? a.error
  if (err) {
    console.error("[covenant-engine][data] load failed:", err.message)
    return { ...empty, loadError: err.message }
  }

  const borrowers = (b.data ?? []).map(toBorrower)
  const facilities = (f.data ?? []).map(toFacility)
  const covenants = (c.data ?? []).map(toCovenant)
  const periods = (p.data ?? []).map(toPeriod)
  const cures = (k.data ?? []).map(toCure)
  const definitions = (d.data ?? []).map(toDefinition)
  const adjustments = (a.data ?? []).map(toAdjustment)
  const defById = new Map(definitions.map((x) => [x.id, x]))
  for (const cov of covenants) cov.ebitdaDefinition = cov.definitionId ? (defById.get(cov.definitionId) ?? null) : null
  const adjByPeriod = new Map<string, Adjustment[]>()
  for (const x of adjustments) adjByPeriod.set(x.periodId, [...(adjByPeriod.get(x.periodId) ?? []), x])
  for (const per of periods) per.adjustments = adjByPeriod.get(per.id) ?? []
  const buffer = effectiveWatchBuffer(ctx)

  const borrowerById = new Map(borrowers.map((x) => [x.id, x]))
  const facilityById = new Map(facilities.map((x) => [x.id, x]))
  const periodsByBorrower = new Map<string, typeof periods>()
  for (const x of periods) periodsByBorrower.set(x.borrowerId, [...(periodsByBorrower.get(x.borrowerId) ?? []), x])

  const views: CovenantView[] = []
  for (const cov of covenants) {
    const facility = facilityById.get(cov.facilityId)
    if (!facility) continue
    const borrower = borrowerById.get(facility.borrowerId)
    if (!borrower) continue
    if (!cov.active || facility.status === "repaid") {
      views.push({ covenant: cov, facility, borrower, results: [], current: null, next: { date: "", result: null }, projected: null })
      continue
    }
    const results = runCovenant(cov, periodsByBorrower.get(borrower.id) ?? [], cures, { today, defaultWatchBufferPct: buffer, horizonMonths: 12 })
    const nextDate = nextTestDate(cov, today)
    views.push({
      covenant: cov,
      facility,
      borrower,
      results,
      current: currentTest(results, today),
      next: { date: nextDate, result: results.find((r) => r.testDate === nextDate) ?? null },
      projected: projectedConcern(results, today),
    })
  }

  const issues = new Map<string, DataIssue[]>()
  for (const borrower of borrowers) {
    const bPeriods = periodsByBorrower.get(borrower.id) ?? []
    const facIds = new Set(facilities.filter((x) => x.borrowerId === borrower.id).map((x) => x.id))
    const required = requiredFields(covenants.filter((x) => facIds.has(x.facilityId)))
    for (const [id, list] of checkAll(bPeriods, required)) {
      // Provenance flags recorded at import (e.g. from CFO Suite) can't be recomputed; keep them.
      const stored = (bPeriods.find((x) => x.id === id)?.issues ?? []).filter((i) => i.code.startsWith("cfo_"))
      issues.set(id, [...stored, ...list])
    }
  }

  // A result that rests on inputs with unreviewed warnings is provisional (for
  // example CFO Suite figures without a cash flow statement, still year to
  // date, or from a balance sheet that does not balance). Say why; never hide it.
  const reviewed = new Set(periods.filter((x) => x.reviewedAt).map((x) => x.id))
  for (const v of views) {
    const def = METRICS[v.covenant.metric]
    const used = new Set<string>([...def.flows, ...def.balances])
    for (const r of v.results) {
      const reasons = new Set<string>()
      for (const id of r.periodIds) {
        if (reviewed.has(id)) continue
        for (const i of issues.get(id) ?? []) {
          // A warning on a figure this covenant doesn't use doesn't make its result provisional.
          if (i.severity !== "warning") continue
          const fields = ISSUE_FIELDS[i.code] ?? (i.field ? [i.field] : null)
          if (!fields || fields.some((f) => used.has(f))) reasons.add(i.message)
        }
      }
      if (reasons.size) r.provisional = [...reasons]
    }
  }

  return {
    ctx, today, connected: true, loadError: null, borrowers, facilities, covenants, periods, cures, definitions, adjustments, views, issues,
    hasSample: borrowers.some((x) => x.isSample) || facilities.some((x) => x.isSample),
  }
})

export function worstFirst(a: CovenantView, b: CovenantView): number {
  const ra = a.current ? STATUS_RANK[a.current.status] : 9
  const rb = b.current ? STATUS_RANK[b.current.status] : 9
  if (ra !== rb) return ra - rb
  return (a.current?.headroomPct ?? 9) - (b.current?.headroomPct ?? 9)
}

/** Warnings that still need a reviewer's sign-off. */
export function unreviewedWarnings(data: WorkspaceData, borrowerId?: string): { periodId: string; issues: DataIssue[] }[] {
  return data.periods
    .filter((p) => (!borrowerId || p.borrowerId === borrowerId) && !p.reviewedAt)
    .map((p) => ({ periodId: p.id, issues: (data.issues.get(p.id) ?? []).filter((i) => i.severity === "warning") }))
    .filter((x) => x.issues.length > 0)
}
