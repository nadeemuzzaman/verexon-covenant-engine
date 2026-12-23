// Reported-to-covenant EBITDA bridge (F12).
//
// Every facility agreement defines "Consolidated EBITDA" in its own words: which
// adjustments may be added back, which may not, and how far. This module takes
// the twelve months of periods a test uses, the adjustments recorded against
// them and the agreement's definition, and returns each step from reported
// EBITDA to the figure the covenant is tested on. Pure and testable.
// Server only (anti-cloning, audit CFO-06): labels, hints and form defaults
// live in ebitda-labels.ts.

import "server-only"
import type { Adjustment, AdjustmentCategory, CategoryRule, Component, EbitdaDefinition, FinancialPeriod } from "./types"
import { ADJUSTMENT_CATEGORIES } from "./types"
import { monthIndex, readableDate } from "./periods"
import { ADJUSTMENT_LABEL, TEST_DATE_CATEGORIES } from "./ebitda-labels"

export { ADJUSTMENT_HINT, ADJUSTMENT_LABEL, OUTSIDE_OVERALL_CAP_BY_DEFAULT, TEST_DATE_CATEGORIES } from "./ebitda-labels"

export type EbitdaBridge = {
  reported: number
  /** Adjustments that count after the agreement's rules and caps. */
  adjustments: number
  components: Component[]
  notes: string[]
}

const fmt = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0)

export const isTestDateBasis = (a: Pick<Adjustment, "basis">) => a.basis === "test_date"

/**
 * Claims stated as at the test date (COV-28): those recorded on the period of
 * the twelve months that ends on the test date. When the chosen period has none,
 * another period ending that month (an actual first) is used, so a claim
 * entered on the quarter still counts when the test is built from a full-year
 * period. Claims at different test dates are never added together.
 */
export function testDateClaims(all: FinancialPeriod[], chosen: FinancialPeriod[], testDate?: string): Adjustment[] {
  const last = chosen.length ? chosen.reduce((a, b) => (b.periodEnd > a.periodEnd ? b : a)) : null
  const idx = testDate ? monthIndex(testDate) : last ? monthIndex(last.periodEnd) : null
  if (idx === null) return []
  const own = (p: FinancialPeriod) => (p.adjustments ?? []).filter(isTestDateBasis)
  if (last && monthIndex(last.periodEnd) === idx && own(last).length) return own(last)
  const others = all
    .filter((p) => monthIndex(p.periodEnd) === idx && own(p).length)
    .sort((a, b) => Number(a.isProjection) - Number(b.isProjection) || b.periodMonths - a.periodMonths)
  return others.length ? own(others[0]) : []
}

/** The cap in dollars for a percent and/or amount rule, or null when neither is set. */
function capFor(pct: number | null, amount: number | null, base: number): number | null {
  const caps: number[] = []
  if (pct !== null && Number.isFinite(pct)) caps.push(Math.max(0, (pct / 100) * base))
  if (amount !== null && Number.isFinite(amount)) caps.push(Math.max(0, amount))
  return caps.length ? Math.min(...caps) : null
}

/**
 * Builds the bridge for the periods a test uses. `reported` is the LTM EBITDA
 * already summed by the caller. Deductions (negative adjustments) always count
 * in full; rules and caps limit only what is added back.
 */
export function ebitdaBridge(
  chosen: FinancialPeriod[],
  reported: number,
  def: EbitdaDefinition | null | undefined,
  opts: { testDateAdjustments?: Adjustment[]; scale?: number } = {},
): EbitdaBridge {
  const notes: string[] = []
  const components: Component[] = [{ label: "LTM EBITDA (reported)", value: reported, field: "ebitda", basis: "ltm" }]

  // `scale` annualises period flows when the twelve months are built from the
  // months since closing (COV-27); claims stated as at the test date are
  // already twelve-month figures and are never scaled.
  const scale = opts.scale && Number.isFinite(opts.scale) && opts.scale > 0 ? opts.scale : 1
  const unitemised = chosen.reduce((sum, p) => sum + num(p.values.ebitda_addbacks), 0) * scale
  // Period flows from every period of the twelve months; test-date claims only
  // from the test date itself (COV-28).
  const flowItems = chosen.flatMap((p) => (p.adjustments ?? []).filter((a) => !isTestDateBasis(a)).map((a) => (scale === 1 ? a : { ...a, amount: a.amount * scale })))
  const claims = opts.testDateAdjustments ?? testDateClaims(chosen, chosen)
  const itemised = [...flowItems, ...claims]
  const claimIds = new Set(claims.map((a) => a.id))
  const stale = chosen.flatMap((p) => (p.adjustments ?? []).filter((a) => isTestDateBasis(a) && !claimIds.has(a.id)).map((a) => ({ a, end: p.periodEnd })))
  for (const c of ADJUSTMENT_CATEGORIES) {
    const old = stale.filter((x) => x.a.category === c)
    if (!old.length) continue
    const dates = [...new Set(old.map((x) => readableDate(x.end)))].join(", ")
    notes.push(`${ADJUSTMENT_LABEL[c]}: the claim as at ${dates} doesn't count at this test. A figure stated as at a test date counts only at that test; the claim for this date is the one recorded on its own period.`)
  }
  for (const c of TEST_DATE_CATEGORIES) {
    const onPeriods = chosen.filter((p) => (p.adjustments ?? []).some((a) => a.category === c && !isTestDateBasis(a))).length
    if (onPeriods > 1) {
      notes.push(`${ADJUSTMENT_LABEL[c]} are entered as period flows on ${onPeriods} periods of these twelve months, so they add up. Agreements usually state them as one figure as at the test date; if so, record them "as at the test date" on the test-date period only.`)
    }
  }

  // No itemised adjustments and no agreement definition: the original single line.
  if (!itemised.length && !def) {
    components.push({ label: "Permitted adjustments", value: unitemised, field: "ebitda_addbacks", basis: "ltm" })
    if (reported > 0 && unitemised / reported > 0.25) {
      notes.push(`Adjustments are ${Math.round((unitemised / reported) * 100)}% of reported EBITDA. Many facilities cap them at 15% to 25%.`)
    }
    return { reported, adjustments: unitemised, components, notes }
  }

  // Positive and negative amounts per category. Unitemised period figures are
  // treated as "other" for the agreement's rules.
  const pos = new Map<AdjustmentCategory, number>()
  const neg = new Map<AdjustmentCategory, number>()
  const add = (c: AdjustmentCategory, v: number) => {
    if (v > 0) pos.set(c, (pos.get(c) ?? 0) + v)
    else if (v < 0) neg.set(c, (neg.get(c) ?? 0) + v)
  }
  for (const a of itemised) add(a.category, a.amount)

  for (const c of ADJUSTMENT_CATEGORIES) {
    const v = flowItems.filter((a) => a.category === c).reduce((s, a) => s + a.amount, 0)
    if (v !== 0) components.push({ label: ADJUSTMENT_LABEL[c], value: v, basis: "ltm" })
    const t = claims.filter((a) => a.category === c).reduce((s, a) => s + a.amount, 0)
    if (t !== 0) components.push({ label: `${ADJUSTMENT_LABEL[c]} (as at the test date)`, value: t })
  }
  if (unitemised !== 0) {
    components.push({ label: "Adjustments entered on the periods (not itemised)", value: unitemised, field: "ebitda_addbacks", basis: "ltm" })
    if (unitemised > 0) pos.set("other", (pos.get("other") ?? 0) + unitemised)
    else neg.set("other", (neg.get("other") ?? 0) + unitemised)
  }

  // COV-41: items the definition itself sets are part of EBITDA as defined, not
  // add-backs: outside every cap, and the cap base starts after them.
  const definitional = (pos.get("definitional") ?? 0) + (neg.get("definitional") ?? 0)
  pos.delete("definitional")
  neg.delete("definitional")
  const claimedPos = [...pos.values()].reduce((s, v) => s + v, 0)
  const negatives = [...neg.values()].reduce((s, v) => s + v, 0)

  if (!def) {
    const total = claimedPos + negatives + definitional
    if (reported > 0 && claimedPos / reported > 0.25) {
      notes.push(`Adjustments are ${Math.round((claimedPos / reported) * 100)}% of reported EBITDA. Many facilities cap them at 15% to 25%. Record the agreement's EBITDA definition to apply its caps.`)
    }
    return { reported, adjustments: total, components, notes }
  }

  const percentRules = def.capPct !== null || Object.values(def.categoryRules).some((r) => r?.capPct !== null && r?.capPct !== undefined)
  // Percentage caps on "EBITDA before add-backs" are measured on EBITDA as the
  // definition sets it, after its own items (COV-41).
  const capBase = reported + definitional
  if (capBase <= 0 && percentRules) notes.push("Reported EBITDA is zero or negative, so percentage caps allow no add-backs.")
  if (definitional !== 0) {
    notes.push(`The definition's own items (${fmt(definitional)}) are part of EBITDA as defined, not add-backs, so no cap applies to them${percentRules ? "; percentage caps are measured after them" : ""}.`)
  }

  // 1. Categories the agreement does not permit, then category caps. Each
  // permitted amount is inside or outside the overall cap (COV-09).
  let capped = 0
  let uncapped = 0
  const outside: AdjustmentCategory[] = []
  for (const c of ADJUSTMENT_CATEGORIES) {
    const p = pos.get(c) ?? 0
    if (p <= 0) continue
    const rule: CategoryRule = def.categoryRules[c] ?? { allowed: true, capPct: null, capAmount: null }
    if (!rule.allowed) {
      components.push({ label: `Not permitted by the agreement: ${ADJUSTMENT_LABEL[c].toLowerCase()}`, value: -p })
      continue
    }
    const cap = capFor(rule.capPct, rule.capAmount, Math.max(0, capBase))
    let allowedAmount = p
    if (cap !== null && p > cap) {
      components.push({ label: `Above the agreement's cap on ${ADJUSTMENT_LABEL[c].toLowerCase()}`, value: -(p - cap) })
      notes.push(`${ADJUSTMENT_LABEL[c]} limited to ${fmt(cap)} by the agreement.`)
      allowedAmount = cap
    }
    if (rule.countsTowardOverallCap === false) {
      uncapped += allowedAmount
      outside.push(c)
    } else {
      capped += allowedAmount
    }
  }

  // 2. Overall cap over the categories inside it. "Adjusted" basis:
  // x <= p * (reported + deductions + add-backs outside the cap + x).
  let overall: number | null = null
  if (def.capPct !== null && Number.isFinite(def.capPct)) {
    const p = def.capPct / 100
    const base = Math.max(0, capBase + negatives + uncapped)
    overall = def.capBasis === "adjusted" ? (p >= 1 ? Infinity : (p * base) / (1 - p)) : p * Math.max(0, capBase)
  }
  if (def.capAmount !== null && Number.isFinite(def.capAmount)) overall = overall === null ? def.capAmount : Math.min(overall, def.capAmount)
  if (overall !== null && capped > overall) {
    components.push({ label: "Above the agreement's overall add-back cap", value: -(capped - overall) })
    notes.push(
      `Add-backs limited to ${fmt(overall)} in total${def.capPct !== null ? ` (${def.capPct}% of EBITDA ${def.capBasis === "adjusted" ? "after" : "before"} adjustments${def.capAmount !== null ? `, or ${fmt(def.capAmount)} if lower` : ""})` : ""}.`,
    )
    capped = overall
  }
  if (overall !== null && outside.length) {
    notes.push(`Outside the overall cap under the agreement: ${outside.map((c) => ADJUSTMENT_LABEL[c].toLowerCase()).join(", ")}.`)
  }
  const permitted = capped + uncapped

  notes.push(`EBITDA as defined in ${def.name}${def.clauseReference ? ` (${def.clauseReference})` : ""}.`)
  return { reported, adjustments: permitted + negatives + definitional, components, notes }
}

/** Cash that may be netted against debt under the agreement. */
export function nettableCash(cash: number, def: EbitdaDefinition | null | undefined): { cash: number; capped: boolean } {
  if (!def || def.cashNettingCap === null || !Number.isFinite(def.cashNettingCap) || cash <= def.cashNettingCap) return { cash, capped: false }
  return { cash: Math.max(0, def.cashNettingCap), capped: true }
}
