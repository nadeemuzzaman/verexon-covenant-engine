// Reported-to-covenant EBITDA bridge (F12).
//
// Every facility agreement defines "Consolidated EBITDA" in its own words: which
// adjustments may be added back, which may not, and how far. This module takes
// the twelve months of periods a test uses, the adjustments recorded against
// them and the agreement's definition, and returns each step from reported
// EBITDA to the figure the covenant is tested on. Pure and testable.

import type { AdjustmentCategory, CategoryRule, Component, EbitdaDefinition, FinancialPeriod } from "./types"
import { ADJUSTMENT_CATEGORIES } from "./types"

export const ADJUSTMENT_LABEL: Record<AdjustmentCategory, string> = {
  restructuring: "Restructuring and reorganisation costs",
  transaction_costs: "Transaction costs",
  one_off_items: "One-off and exceptional items",
  non_cash_items: "Non-cash items",
  run_rate_synergies: "Run-rate cost savings and synergies",
  pro_forma_acquisitions: "Pro forma EBITDA of acquisitions",
  other: "Other adjustments",
}

export const ADJUSTMENT_HINT: Record<AdjustmentCategory, string> = {
  restructuring: "Severance, site closures, reorganisation fees.",
  transaction_costs: "Fees for financings, acquisitions or disposals.",
  one_off_items: "Litigation settlements, exceptional losses or gains.",
  non_cash_items: "Share-based pay, impairments, unrealised losses.",
  run_rate_synergies: "Savings expected but not yet in the figures. Agreements usually cap these hardest.",
  pro_forma_acquisitions: "Earnings of a business acquired during the twelve months, for the months before completion.",
  other: "Anything the agreement permits that fits no other heading.",
}

export type EbitdaBridge = {
  reported: number
  /** Adjustments that count after the agreement's rules and caps. */
  adjustments: number
  components: Component[]
  notes: string[]
}

const fmt = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0)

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
export function ebitdaBridge(chosen: FinancialPeriod[], reported: number, def: EbitdaDefinition | null | undefined): EbitdaBridge {
  const notes: string[] = []
  const components: Component[] = [{ label: "LTM EBITDA (reported)", value: reported, field: "ebitda", basis: "ltm" }]

  const unitemised = chosen.reduce((sum, p) => sum + num(p.values.ebitda_addbacks), 0)
  const itemised = chosen.flatMap((p) => p.adjustments ?? [])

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
    const v = itemised.filter((a) => a.category === c).reduce((s, a) => s + a.amount, 0)
    if (v !== 0) components.push({ label: ADJUSTMENT_LABEL[c], value: v, basis: "ltm" })
  }
  if (unitemised !== 0) {
    components.push({ label: "Adjustments entered on the periods (not itemised)", value: unitemised, field: "ebitda_addbacks", basis: "ltm" })
    if (unitemised > 0) pos.set("other", (pos.get("other") ?? 0) + unitemised)
    else neg.set("other", (neg.get("other") ?? 0) + unitemised)
  }

  const claimedPos = [...pos.values()].reduce((s, v) => s + v, 0)
  const negatives = [...neg.values()].reduce((s, v) => s + v, 0)

  if (!def) {
    const total = claimedPos + negatives
    if (reported > 0 && claimedPos / reported > 0.25) {
      notes.push(`Adjustments are ${Math.round((claimedPos / reported) * 100)}% of reported EBITDA. Many facilities cap them at 15% to 25%. Record the agreement's EBITDA definition to apply its caps.`)
    }
    return { reported, adjustments: total, components, notes }
  }

  const percentRules = def.capPct !== null || Object.values(def.categoryRules).some((r) => r?.capPct !== null && r?.capPct !== undefined)
  if (reported <= 0 && percentRules) notes.push("Reported EBITDA is zero or negative, so percentage caps allow no add-backs.")

  // 1. Categories the agreement does not permit, then category caps.
  let permitted = 0
  for (const c of ADJUSTMENT_CATEGORIES) {
    const p = pos.get(c) ?? 0
    if (p <= 0) continue
    const rule: CategoryRule = def.categoryRules[c] ?? { allowed: true, capPct: null, capAmount: null }
    if (!rule.allowed) {
      components.push({ label: `Not permitted by the agreement: ${ADJUSTMENT_LABEL[c].toLowerCase()}`, value: -p })
      continue
    }
    const cap = capFor(rule.capPct, rule.capAmount, Math.max(0, reported))
    if (cap !== null && p > cap) {
      components.push({ label: `Above the agreement's cap on ${ADJUSTMENT_LABEL[c].toLowerCase()}`, value: -(p - cap) })
      notes.push(`${ADJUSTMENT_LABEL[c]} limited to ${fmt(cap)} by the agreement.`)
      permitted += cap
    } else {
      permitted += p
    }
  }

  // 2. Overall cap. "Adjusted" basis: x <= p * (reported + deductions + x).
  let overall: number | null = null
  if (def.capPct !== null && Number.isFinite(def.capPct)) {
    const p = def.capPct / 100
    const base = Math.max(0, reported + negatives)
    overall = def.capBasis === "adjusted" ? (p >= 1 ? Infinity : (p * base) / (1 - p)) : p * Math.max(0, reported)
  }
  if (def.capAmount !== null && Number.isFinite(def.capAmount)) overall = overall === null ? def.capAmount : Math.min(overall, def.capAmount)
  if (overall !== null && permitted > overall) {
    components.push({ label: "Above the agreement's overall add-back cap", value: -(permitted - overall) })
    notes.push(
      `Add-backs limited to ${fmt(overall)} in total${def.capPct !== null ? ` (${def.capPct}% of EBITDA ${def.capBasis === "adjusted" ? "after" : "before"} adjustments${def.capAmount !== null ? `, or ${fmt(def.capAmount)} if lower` : ""})` : ""}.`,
    )
    permitted = overall
  }

  notes.push(`EBITDA as defined in ${def.name}${def.clauseReference ? ` (${def.clauseReference})` : ""}.`)
  return { reported, adjustments: permitted + negatives, components, notes }
}

/** Cash that may be netted against debt under the agreement. */
export function nettableCash(cash: number, def: EbitdaDefinition | null | undefined): { cash: number; capped: boolean } {
  if (!def || def.cashNettingCap === null || !Number.isFinite(def.cashNettingCap) || cash <= def.cashNettingCap) return { cash, capped: false }
  return { cash: Math.max(0, def.cashNettingCap), capped: true }
}
