// The covenant engine: test schedule, threshold in force on each date, cures
// and waivers, status and headroom. Pure functions with no database access,
// so every number on screen and on a certificate can be re-derived and tested.
//
// Server only (anti-cloning, audit CFO-06): labels live in engine-labels.ts.

import "server-only"
import { METRICS, computeMetric, type CureApplication } from "./metrics"
import { addMonths, monthIndex, readableDate, toMonthEnd } from "./periods"
import { CURE_TREATMENT_LABEL } from "./engine-labels"
import { fmtMetric } from "./format"
import type { CarriedCure, Covenant, Cure, CureTreatment, FinancialPeriod, Frequency, TestResult, TestStatus } from "./types"

export { CURE_TREATMENT_LABEL, FREQUENCY_LABEL, STATUS_LABEL, STATUS_RANK } from "./engine-labels"

export const FREQUENCY_MONTHS: Record<Frequency, number> = { monthly: 1, quarterly: 3, semi_annual: 6, annual: 12 }

/** Test dates from the first test date up to and including `until` (month ends). */
type Schedule = Pick<Covenant, "firstTestDate" | "frequency" | "frequencyChanges">

/**
 * The test date after `d` on the covenant's schedule (COV-40): the frequency in
 * force steps forward, unless a change's first test date comes first, in which
 * case that date is next and the new frequency applies from it.
 */
function stepSchedule(cov: Schedule, d: string, freq: Frequency): { date: string; freq: Frequency } {
  const candidate = addMonths(d, FREQUENCY_MONTHS[freq])
  const change = (cov.frequencyChanges ?? [])
    .map((c) => ({ from: toMonthEnd(c.from), frequency: c.frequency }))
    .filter((c) => c.from > d && c.from <= candidate)
    .sort((a, b) => a.from.localeCompare(b.from))[0]
  return change ? { date: change.from, freq: change.frequency } : { date: candidate, freq }
}

/** Test dates from the first test date up to `until`, following any frequency changes. */
export function testDates(cov: Schedule, until: string, max = 120): string[] {
  const out: string[] = []
  let d = toMonthEnd(cov.firstTestDate)
  let freq = cov.frequency
  const end = monthIndex(until)
  while (monthIndex(d) <= end && out.length < max) {
    out.push(d)
    const next = stepSchedule(cov, d, freq)
    d = next.date
    freq = next.freq
  }
  return out
}

/** The next test date strictly after `after`. */
export function nextTestDate(cov: Schedule, after: string): string {
  let d = toMonthEnd(cov.firstTestDate)
  let freq = cov.frequency
  let guard = 0
  while (d <= after && guard < 1200) {
    const next = stepSchedule(cov, d, freq)
    d = next.date
    freq = next.freq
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

/**
 * Compares at a fixed precision (COV-11): figures scaled from thousands or
 * millions carry binary rounding noise (2.015 x 1e6 = 2015000.0000000002), which
 * must never turn a ratio exactly at the threshold into a breach. Nine
 * significant decimals is far below any precision an agreement states.
 */
export function atPrecision(v: number): number {
  return Number.isFinite(v) ? Math.round(v * 1e9) / 1e9 : v
}

function passes(value: number, threshold: number, operator: "max" | "min"): boolean {
  const v = atPrecision(value)
  const t = atPrecision(threshold)
  return operator === "max" ? v <= t : v >= t
}

export type RunOptions = {
  today: string
  /** Workspace or app default, in percent (e.g. 15). Covenant-level value wins. */
  defaultWatchBufferPct: number
}

const LEVERAGE: ReadonlySet<string> = new Set(["net_leverage", "total_leverage"])
const CASH_FLOW: ReadonlySet<string> = new Set(["interest_cover", "dscr", "fccr"])

/**
 * Where an equity cure goes for this covenant (COV-02). Leverage covenants
 * follow the agreement's cure type: deemed EBITDA, or cash applied to reduce
 * (net) debt. Every other covenant uses the metric's own cure target.
 */
export function cureApplication(cov: Pick<Covenant, "metric" | "cureType">): CureApplication | null {
  const def = METRICS[cov.metric]
  if (!def.cureTarget) return null
  if (LEVERAGE.has(cov.metric) && cov.cureType === "debt") return "net_debt"
  return def.cureTarget
}

/**
 * Equity cures on earlier test dates that are still deemed EBITDA at this test
 * (COV-01): an EBITDA cure counts as EBITDA of the cured quarter, so it stays
 * in every later LTM window that still contains that quarter. Only a cure that
 * actually cured its own test carries; a debt cure never carries.
 */
function carriedCures(
  cov: Covenant,
  testDate: string,
  periods: FinancialPeriod[],
  cures: Cure[],
  opts: RunOptions,
  memo: Map<string, TestResult>,
): CarriedCure[] {
  if (cureApplication(cov) !== "ebitda" || !cov.equityCureAllowed) return []
  // COV-R3-06: some agreements limit a cash-flow cure to the period it cured.
  if (cov.cureCarryForward === false && CASH_FLOW.has(cov.metric)) return []
  const windowStart = monthIndex(testDate) - 11
  const dates = [
    ...new Set(
      cures
        .filter((c) => c.covenantId === cov.id && c.kind === "equity_cure" && c.testDate < testDate && monthIndex(c.testDate) >= windowStart)
        .map((c) => c.testDate),
    ),
  ].sort()
  const out: CarriedCure[] = []
  for (const d of dates) {
    const prior = runTestMemo(cov, d, periods, cures, opts, memo)
    if (prior.status !== "cured" || prior.cureApplied?.kind !== "equity_cure" || prior.cureApplied.treatment !== "ebitda") continue
    const amount = prior.cureApplied.amount ?? 0
    if (!amount) continue
    out.push({ testDate: d, amount, reference: prior.cureApplied.reference, periodIds: prior.periodIds })
  }
  return out
}

/**
 * The smallest whole cure amount that would restore compliance, or null when
 * none would (for example EBITDA cures can't fix a negative-EBITDA forced
 * breach). The cure is monotonic in every metric, so bisection is exact to
 * the unit.
 */
function cureNeeded(passesWith: (amount: number) => boolean, tried: number): number | null {
  let lo = Math.max(tried, 0)
  let hi = Math.max(tried * 2, 1)
  for (let i = 0; i < 60 && !passesWith(hi); i++) hi *= 2
  if (!passesWith(hi)) return null
  for (let i = 0; i < 80 && hi - lo > 0.5; i++) {
    const mid = (lo + hi) / 2
    if (passesWith(mid)) hi = mid
    else lo = mid
  }
  const whole = Math.ceil(hi - 1e-9)
  return passesWith(whole) ? whole : whole + 1
}

function runTestMemo(cov: Covenant, testDate: string, periods: FinancialPeriod[], cures: Cure[], opts: RunOptions, memo: Map<string, TestResult>): TestResult {
  const key = `${cov.id}|${testDate}`
  const hit = memo.get(key)
  if (hit) return hit
  const r = runTestCore(cov, testDate, periods, cures, opts, memo)
  memo.set(key, r)
  return r
}

/**
 * COV-46: where the agreement deems a financial covenant breach remedied when
 * the covenant is met at the next test date, a breach followed by an actual
 * (not projected) pass at the next test keeps its Breach status in the history
 * and records the date it was deemed remedied. Applied after the core
 * calculation, so cure counting and carried cures never depend on it.
 */
function withDeemedRemedy(cov: Covenant, r: TestResult, periods: FinancialPeriod[], cures: Cure[], opts: RunOptions, memo: Map<string, TestResult>): TestResult {
  if (!cov.deemedRemedy || r.status !== "breach") return r
  const next = nextTestDate(cov, r.testDate)
  if (next > opts.today) return r
  const n = runTestMemo(cov, next, periods, cures, opts, memo)
  if ((n.status !== "pass" && n.status !== "watch") || n.projected) return r
  return { ...r, deemedRemediedAt: next, notes: [...r.notes, `Deemed remedied: the covenant was met at the next test date (${readableDate(next)}), as the agreement provides. The breach stays in the history.`] }
}

/** Runs one covenant at one test date (see runTestCore), with any deemed remedy (COV-46). */
export function runTest(
  cov: Covenant,
  testDate: string,
  periods: FinancialPeriod[],
  cures: Cure[],
  opts: RunOptions,
  memo: Map<string, TestResult> = new Map(),
): TestResult {
  return withDeemedRemedy(cov, runTestCore(cov, testDate, periods, cures, opts, memo), periods, cures, opts, memo)
}

/**
 * Runs one covenant at one test date. `memo` caches earlier tests of the same
 * run, which a later test needs to know which cures still carry (COV-01).
 */
function runTestCore(
  cov: Covenant,
  testDate: string,
  periods: FinancialPeriod[],
  cures: Cure[],
  opts: RunOptions,
  memo: Map<string, TestResult> = new Map(),
): TestResult {
  const def = METRICS[cov.metric]
  const application = cureApplication(cov)
  const carried = carriedCures(cov, testDate, periods, cures, opts, memo)
  const deemedEbitda = carried.map((c) => ({ testDate: c.testDate, amount: c.amount }))
  const forDate = cures.filter((c) => c.covenantId === cov.id && c.testDate === testDate)
  const reset = forDate.find((c) => c.kind === "threshold_reset")
  const waiver = forDate.find((c) => c.kind === "waiver")
  const recordedCure = forDate.find((c) => c.kind === "equity_cure")
  // Equity cures count against the facility's limit in test-date order, and
  // only cures that were actually applied count (COV-10): a cure recorded for a
  // test that passed without it, or one that was refused, uses up nothing. A
  // cure beyond the limit is shown but not applied.
  let priorCures = 0
  let consecutive: string | null = null
  if (recordedCure && cov.equityCureAllowed && application) {
    const earlier = [...new Set(cures.filter((c) => c.covenantId === cov.id && c.kind === "equity_cure" && c.testDate < testDate).map((c) => c.testDate))].sort()
    const applied = new Set(earlier.filter((d) => runTestMemo(cov, d, periods, cures, opts, memo).cureApplied?.kind === "equity_cure"))
    priorCures = applied.size
    if (cov.noConsecutiveCures) {
      const schedule = testDates(cov, testDate)
      const prev = schedule[schedule.length - 1] === testDate ? schedule[schedule.length - 2] : schedule[schedule.length - 1]
      if (prev && applied.has(prev)) consecutive = prev
    }
  }
  const overLimit = !!recordedCure && cov.equityCureAllowed && !!application && priorCures >= cov.maxCures
  const equityCure = cov.equityCureAllowed && !overLimit && !consecutive ? recordedCure : undefined
  const threshold = reset?.resetThreshold ?? thresholdAt(cov, testDate)
  const buffer = (cov.watchBufferPct ?? opts.defaultWatchBufferPct) / 100

  const base = {
    covenantId: cov.id,
    testDate,
    threshold,
    operator: def.operator,
  }

  const annualiseFrom = cov.annualiseFrom ?? null
  const raw = computeMetric(def, { periods, testDate, threshold, cure: null, definition: cov.ebitdaDefinition, deemedEbitda, annualiseFrom, leaseBasis: cov.leaseBasis ?? null })
  const isFuture = testDate > opts.today
  const notes = [...raw.notes]
  for (const c of carried) {
    notes.push(
      `LTM EBITDA includes ${c.amount.toLocaleString("en-US")} of deemed EBITDA from the equity cure at the ${readableDate(c.testDate)} test${c.reference ? ` (${c.reference})` : ""}: the cured quarter is still inside these twelve months.`,
    )
  }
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
      carriedCures: carried,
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

  if (!outcome.ok && equityCure && application && equityCure.amount) {
    const cured = computeMetric(def, { periods, testDate, threshold, cure: { target: application, amount: equityCure.amount }, definition: cov.ebitdaDefinition, deemedEbitda, annualiseFrom, leaseBasis: cov.leaseBasis ?? null })
    const cOutcome = evaluate(cured)
    // A debt cure on total leverage repays debt; on net leverage it reduces net
    // debt (COV-R3-06: the note now says what the bridge shows).
    const treatment: CureTreatment = application === "net_debt" && cov.metric === "total_leverage" ? "debt" : application
    cureApplied = { kind: "equity_cure", amount: equityCure.amount, reference: equityCure.reference, treatment }
    // An applied cure is part of the calculation even when it is not enough,
    // so the result shows the ratio after it (COV-02: a cash cure of 20 on net
    // debt 450 and EBITDA 100 gives 4.30x, still a breach).
    result = cured
    if (cOutcome.ok) {
      outcome = cOutcome
      notes.push(`Equity cure of ${equityCure.amount.toLocaleString("en-US")} applied ${CURE_TREATMENT_LABEL[treatment]}${equityCure.reference ? ` (${equityCure.reference})` : ""}.`)
    } else {
      // COV-R3-06: say where the cure left the ratio and how far short it fell.
      const dollars = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) ? `$${Math.round(n).toLocaleString("en-US")}` : "n/a")
      const after = cured.value !== null && !cured.forcedBreach ? ` The result after the cure is ${fmtMetric(cov.metric, cured.value, dollars)} against a ${def.operator === "max" ? "maximum" : "minimum"} of ${fmtMetric(cov.metric, threshold, dollars)}.` : ""
      const needed = cureNeeded((amount) => evaluate(computeMetric(def, { periods, testDate, threshold, cure: { target: application, amount }, definition: cov.ebitdaDefinition, deemedEbitda, annualiseFrom, leaseBasis: cov.leaseBasis ?? null })).ok, equityCure.amount)
      const short = needed !== null ? ` A cure of at least ${needed.toLocaleString("en-US")} (${(needed - equityCure.amount).toLocaleString("en-US")} more) would have been needed.` : " No cure amount would restore compliance on these figures."
      notes.push(`The recorded equity cure of ${equityCure.amount.toLocaleString("en-US")}, applied ${CURE_TREATMENT_LABEL[treatment]} as the agreement provides, is not enough to restore compliance.${after}${short}`)
    }
  } else if (recordedCure && !application) {
    // COV-10: never ignore a recorded cure without saying so.
    notes.push(`An equity cure is recorded, but ${def.name.toLowerCase()} can't be cured by an equity contribution under the starting-point calculation, so it was not applied. If the agreement allows it, record a waiver or a threshold reset instead.`)
  } else if (!outcome.ok && !cov.equityCureAllowed && recordedCure) {
    notes.push("An equity cure is recorded, but this covenant doesn't allow cures, so it was not applied.")
  } else if (!outcome.ok && consecutive) {
    notes.push(`An equity cure is recorded, but the agreement doesn't allow cures at consecutive test dates and a cure was applied at the ${readableDate(consecutive)} test, so it was not applied.`)
  } else if (!outcome.ok && overLimit) {
    notes.push(`An equity cure is recorded, but the ${cov.maxCures} permitted cure${cov.maxCures === 1 ? " was" : "s were"} already used on earlier tests, so it was not applied.`)
  } else if (outcome.ok && recordedCure && cov.equityCureAllowed) {
    notes.push("An equity cure is recorded for this test date, but the covenant was met without it, so it was not applied and doesn't count towards the cure limit.")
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
    carriedCures: carried,
    ...(status === "waived" ? { waiverReference: waiver?.reference ?? null } : {}),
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
  const memo = new Map<string, TestResult>()
  return testDates(cov, until).map((d) => withDeemedRemedy(cov, runTestMemo(cov, d, periods, cures, opts, memo), periods, cures, opts, memo))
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
