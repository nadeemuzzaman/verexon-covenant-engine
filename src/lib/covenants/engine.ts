// The covenant engine: test schedule, threshold in force on each date, cures
// and waivers, status and headroom. Pure functions with no database access,
// so every number on screen and on a certificate can be re-derived and tested.

import { METRICS, computeMetric } from "./metrics"
import { addMonths, monthIndex, toMonthEnd } from "./periods"
import type { Covenant, Cure, FinancialPeriod, Frequency, TestResult, TestStatus } from "./types"

export const FREQUENCY_MONTHS: Record<Frequency, number> = { monthly: 1, quarterly: 3, semi_annual: 6, annual: 12 }
export const FREQUENCY_LABEL: Record<Frequency, string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  semi_annual: "Half-yearly",
  annual: "Annually",
}

/** Test dates from the first test date up to and including `until` (month ends). */
export function testDates(cov: Pick<Covenant, "firstTestDate" | "frequency">, until: string, max = 120): string[] {
  const step = FREQUENCY_MONTHS[cov.frequency]
  const out: string[] = []
  let d = toMonthEnd(cov.firstTestDate)
  const end = monthIndex(until)
  while (monthIndex(d) <= end && out.length < max) {
    out.push(d)
    d = addMonths(d, step)
  }
  return out
}

/** The next test date strictly after `after`. */
export function nextTestDate(cov: Pick<Covenant, "firstTestDate" | "frequency">, after: string): string {
  const step = FREQUENCY_MONTHS[cov.frequency]
  let d = toMonthEnd(cov.firstTestDate)
  let guard = 0
  while (d <= after && guard < 1200) {
    d = addMonths(d, step)
    guard++
  }
  return d
}

/** Threshold in force on a date: the latest step-down effective on or before it. */
export function thresholdAt(cov: Pick<Covenant, "threshold" | "stepDowns">, date: string): number {
  let t = cov.threshold
  let best = ""
  for (const s of cov.stepDowns ?? []) {
    if (s.effectiveFrom <= date && s.effectiveFrom >= best && Number.isFinite(s.threshold)) {
      t = s.threshold
      best = s.effectiveFrom
    }
  }
  return t
}

export function headroomPct(value: number, threshold: number, operator: "max" | "min"): number | null {
  if (!Number.isFinite(value) || !Number.isFinite(threshold) || threshold === 0) return null
  return operator === "max" ? (threshold - value) / Math.abs(threshold) : (value - threshold) / Math.abs(threshold)
}

function passes(value: number, threshold: number, operator: "max" | "min"): boolean {
  return operator === "max" ? value <= threshold : value >= threshold
}

export type RunOptions = {
  today: string
  /** Workspace or app default, in percent (e.g. 15). Covenant-level value wins. */
  defaultWatchBufferPct: number
}

/** Runs one covenant at one test date. */
export function runTest(
  cov: Covenant,
  testDate: string,
  periods: FinancialPeriod[],
  cures: Cure[],
  opts: RunOptions,
): TestResult {
  const def = METRICS[cov.metric]
  const forDate = cures.filter((c) => c.covenantId === cov.id && c.testDate === testDate)
  const reset = forDate.find((c) => c.kind === "threshold_reset")
  const waiver = forDate.find((c) => c.kind === "waiver")
  // Equity cures count against the facility's limit in test-date order. A cure
  // beyond the limit (for example after the covenant was edited down) is shown
  // but not applied.
  const priorCures = new Set(
    cures.filter((c) => c.covenantId === cov.id && c.kind === "equity_cure" && c.testDate < testDate).map((c) => c.testDate),
  ).size
  const recordedCure = forDate.find((c) => c.kind === "equity_cure")
  const overLimit = !!recordedCure && cov.equityCureAllowed && priorCures >= cov.maxCures
  const equityCure = cov.equityCureAllowed && !overLimit ? recordedCure : undefined
  const threshold = reset?.resetThreshold ?? thresholdAt(cov, testDate)
  const buffer = (cov.watchBufferPct ?? opts.defaultWatchBufferPct) / 100

  const base = {
    covenantId: cov.id,
    testDate,
    threshold,
    operator: def.operator,
  }

  const raw = computeMetric(def, { periods, testDate, threshold, cure: null, definition: cov.ebitdaDefinition })
  const isFuture = testDate > opts.today
  const notes = [...raw.notes]
  if (reset) notes.push(`Threshold reset to ${threshold} for this test${reset.reference ? ` (${reset.reference})` : ""}.`)

  if (raw.missing) {
    return {
      ...base,
      status: isFuture ? "upcoming" : "not_available",
      projected: raw.projected,
      value: null,
      headroomPct: null,
      cushion: null,
      components: [],
      notes: [raw.missing, ...notes],
      periodIds: raw.periodIds,
      cureApplied: null,
    }
  }

  const evaluate = (c: typeof raw): { ok: boolean; reason: string | null } => {
    if (c.forcedBreach) return { ok: false, reason: c.forcedBreach }
    if (c.forcedPass) return { ok: true, reason: c.forcedPass }
    return { ok: passes(c.value as number, threshold, def.operator), reason: null }
  }

  let result = raw
  let outcome = evaluate(raw)
  let cureApplied: TestResult["cureApplied"] = null

  if (!outcome.ok && equityCure && def.cureTarget && equityCure.amount) {
    const cured = computeMetric(def, { periods, testDate, threshold, cure: { target: def.cureTarget, amount: equityCure.amount }, definition: cov.ebitdaDefinition })
    const cOutcome = evaluate(cured)
    cureApplied = { kind: "equity_cure", amount: equityCure.amount, reference: equityCure.reference }
    if (cOutcome.ok) {
      result = cured
      outcome = cOutcome
      notes.push(`Equity cure of ${equityCure.amount.toLocaleString("en-US")} applied${equityCure.reference ? ` (${equityCure.reference})` : ""}.`)
    } else {
      notes.push("The recorded equity cure is not enough to restore compliance.")
    }
  } else if (!outcome.ok && !cov.equityCureAllowed && recordedCure) {
    notes.push("An equity cure is recorded, but this covenant doesn't allow cures, so it was not applied.")
  } else if (!outcome.ok && overLimit) {
    notes.push(`An equity cure is recorded, but the ${cov.maxCures} permitted cure${cov.maxCures === 1 ? " was" : "s were"} already used on earlier tests, so it was not applied.`)
  }

  if (outcome.reason) notes.unshift(outcome.reason)

  const value = result.value
  const head = value !== null && !result.forcedPass && !result.forcedBreach ? headroomPct(value, threshold, def.operator) : null

  let status: TestStatus
  if (!outcome.ok) status = waiver ? "waived" : "breach"
  else if (cureApplied && result !== raw) status = "cured"
  else if (head !== null && head < buffer) status = "watch"
  else status = "pass"

  if (status === "waived") notes.push(`Breach waived${waiver?.reference ? ` (${waiver.reference})` : ""}.`)

  return {
    ...base,
    status,
    projected: result.projected,
    value,
    headroomPct: head,
    cushion: result.cushion,
    components: result.components,
    notes,
    periodIds: result.periodIds,
    cureApplied: status === "cured" ? cureApplied : null,
  }
}

/** All tests for a covenant up to a horizon past today, oldest first. */
export function runCovenant(
  cov: Covenant,
  periods: FinancialPeriod[],
  cures: Cure[],
  opts: RunOptions & { horizonMonths?: number },
): TestResult[] {
  const until = addMonths(opts.today, opts.horizonMonths ?? 12)
  return testDates(cov, until).map((d) => runTest(cov, d, periods, cures, opts))
}

export const STATUS_LABEL: Record<TestStatus, string> = {
  pass: "Compliant",
  watch: "Watch",
  breach: "Breach",
  waived: "Waived",
  cured: "Cured",
  not_available: "Data needed",
  upcoming: "Upcoming",
}

/** Severity for sorting: worst first. */
export const STATUS_RANK: Record<TestStatus, number> = {
  breach: 0,
  not_available: 1,
  watch: 2,
  waived: 3,
  cured: 4,
  upcoming: 5,
  pass: 6,
}

/** The test that matters now: the latest test on or before today with a result, else the latest past one. */
export function currentTest(results: TestResult[], today: string): TestResult | null {
  const past = results.filter((r) => r.testDate <= today)
  return past.length ? past[past.length - 1] : null
}

/** The first future test that is projected to fail or fall into watch. */
/** The projection that matters most: the first projected breach, otherwise the first projected watch. */
export function projectedConcern(results: TestResult[], today: string): TestResult | null {
  const ahead = results.filter((r) => r.testDate > today && r.projected)
  return ahead.find((r) => r.status === "breach") ?? ahead.find((r) => r.status === "watch") ?? null
}
