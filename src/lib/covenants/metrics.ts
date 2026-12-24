// The covenant library: each financial covenant's starting-point definition, the
// direction of the test, the inputs it needs and how it is calculated.
//
// Definitions follow common leveraged and mid-market facility drafting. Every
// facility agreement defines its own terms, so each covenant in a workspace
// also carries the agreement's own wording (definition, clause reference),
// shown next to the result. The calculation here is a starting point; where
// the agreement differs (its usual exclusions are listed per metric, COV-43),
// the user records the difference and an adjustment.
//
// Server only (anti-cloning, audit CFO-06): the browser imports names and
// units from metrics-labels.ts; forms receive display text as props.

import "server-only"
import { ebitdaBridge, nettableCash, testDateClaims } from "./ebitda"
import { fieldLabel, ltm, monthIndex, pointBalance, readableDate, selectLtmPeriods } from "./periods"
import { METRIC_LABELS, type MetricFormHint, type MetricLabel } from "./metrics-labels"
import type { DeemedEbitda, LeaseBasis, BalanceField, Component, EbitdaDefinition, FinancialPeriod, FlowField, MetricKey } from "./types"

export type { MetricFormHint, MetricKind } from "./metrics-labels"

export type MetricDef = MetricLabel & {
  /** Plain-words formula shown to the user. */
  formula: string
  /** What the covenant protects, one sentence. */
  purpose: string
  /** Typical market range, as guidance only. */
  typical: string
  flows: FlowField[]
  balances: BalanceField[]
  /** What an equity cure adds to. */
  cureTarget: "ebitda" | "cash" | "equity" | "current_assets" | null
  /** What agreements usually exclude or add that the starting point doesn't (COV-43). */
  usuallyDiffers?: string
}

const EBITDA_DIFFERS = "EBITDA on LMA or LSTA terms usually also leaves out unrealised FX and hedging gains and losses, pension items other than current service cost, and the share of joint-venture or associate profits (dividends received count instead). Record differences as adjustments; the definition's own items go under \"Items the definition itself sets\"."
const FINANCE_DIFFERS = "Finance Charges usually leave out amortised arrangement fees, unrealised FX and hedging mark-to-market on debt and pension interest, and include capitalised interest. Profit-and-loss finance cost (from management accounts or CFO Suite) includes amortised fees under IFRS, so enter the agreement's Finance Charges where they differ."
const DEBT_DIFFERS = "Total debt usually includes finance leases (all lease liabilities if the agreement isn't on frozen GAAP) and guarantees of borrowed money, counts hedging only when closed out, and leaves out shareholder loans subordinated under the intercreditor agreement."

export const METRICS: Record<MetricKey, MetricDef> = {
  net_leverage: {
    ...METRIC_LABELS.net_leverage,
    formula: "(Total debt - Cash) / LTM adjusted EBITDA",
    purpose: "Caps debt relative to earnings, the lender's main measure of repayment capacity.",
    typical: "Senior: 2.5x to 4.0x. Unitranche: 4.0x to 6.0x.",
    flows: ["ebitda", "ebitda_addbacks"],
    balances: ["total_debt", "cash"],
    cureTarget: "ebitda",
    usuallyDiffers: EBITDA_DIFFERS + " " + DEBT_DIFFERS,
  },
  total_leverage: {
    ...METRIC_LABELS.total_leverage,
    formula: "Total debt / LTM adjusted EBITDA",
    purpose: "Caps gross debt relative to earnings, without credit for cash held.",
    typical: "3.0x to 5.0x.",
    flows: ["ebitda", "ebitda_addbacks"],
    balances: ["total_debt"],
    cureTarget: "ebitda",
    usuallyDiffers: EBITDA_DIFFERS + " " + DEBT_DIFFERS,
  },
  interest_cover: {
    ...METRIC_LABELS.interest_cover,
    formula: "LTM adjusted EBITDA / LTM interest expense",
    purpose: "Checks that earnings comfortably pay the interest bill.",
    typical: "2.0x to 4.0x.",
    flows: ["ebitda", "ebitda_addbacks", "interest_expense"],
    balances: [],
    cureTarget: "ebitda",
    usuallyDiffers: EBITDA_DIFFERS + " " + FINANCE_DIFFERS,
  },
  dscr: {
    ...METRIC_LABELS.dscr,
    formula: "(LTM adjusted EBITDA - LTM cash taxes - LTM capex) / (LTM interest + LTM scheduled principal)",
    purpose: "Checks that cash flow available for debt service covers interest and scheduled repayments.",
    typical: "1.10x to 1.35x.",
    flows: ["ebitda", "ebitda_addbacks", "taxes_paid", "capex", "interest_expense", "scheduled_principal"],
    balances: [],
    cureTarget: "ebitda",
    usuallyDiffers: EBITDA_DIFFERS + " " + FINANCE_DIFFERS,
  },
  fccr: {
    ...METRIC_LABELS.fccr,
    formula: "(LTM adjusted EBITDA - LTM cash taxes - LTM capex) / (LTM interest + LTM scheduled principal + LTM lease payments), with rent counted once: added back on the EBITDAR basis, principal element only under IFRS 16",
    purpose: "Like debt service cover, but also counts lease and rent payments as fixed charges.",
    typical: "1.0x to 1.25x.",
    flows: ["ebitda", "ebitda_addbacks", "taxes_paid", "capex", "interest_expense", "scheduled_principal", "lease_payments"],
    balances: [],
    cureTarget: "ebitda",
    usuallyDiffers: EBITDA_DIFFERS + " " + FINANCE_DIFFERS,
  },
  current_ratio: {
    ...METRIC_LABELS.current_ratio,
    formula: "Current assets / Current liabilities, at the test date",
    purpose: "Checks short-term liquidity: current assets cover current obligations.",
    typical: "1.0x to 1.5x.",
    flows: [],
    balances: ["current_assets", "current_liabilities"],
    cureTarget: "current_assets",
  },
  min_liquidity: {
    ...METRIC_LABELS.min_liquidity,
    formula: "Cash and cash equivalents at the test date",
    purpose: "Keeps a cash floor, common in venture debt and for loss-making borrowers.",
    typical: "Often 3 to 6 months of operating cash burn.",
    flows: [],
    balances: ["cash"],
    cureTarget: "cash",
  },
  min_net_worth: {
    ...METRIC_LABELS.min_net_worth,
    formula: "Total equity at the test date",
    purpose: "Keeps a cushion of shareholder capital below the lender.",
    typical: "Set against the opening balance sheet, often with a step-up.",
    flows: [],
    balances: ["total_equity"],
    cureTarget: "equity",
  },
  min_tangible_net_worth: {
    ...METRIC_LABELS.min_tangible_net_worth,
    formula: "Total equity - Intangible assets and goodwill, at the test date",
    purpose: "Net worth backed by tangible assets, excluding goodwill and intangibles.",
    typical: "Set against the opening balance sheet.",
    flows: [],
    balances: ["total_equity", "intangible_assets"],
    cureTarget: "equity",
  },
  max_capex: {
    ...METRIC_LABELS.max_capex,
    formula: "LTM capital expenditure",
    purpose: "Limits cash spent on fixed assets so it stays available for debt service.",
    typical: "Set from the business plan, often with a carry-forward.",
    flows: ["capex"],
    balances: [],
    cureTarget: null,
  },
  gearing: {
    ...METRIC_LABELS.gearing,
    formula: "Total debt / Total equity, at the test date",
    purpose: "Caps debt relative to shareholder capital.",
    typical: "1.0x to 2.5x.",
    flows: [],
    balances: ["total_debt", "total_equity"],
    cureTarget: "equity",
  },
  min_revenue: {
    ...METRIC_LABELS.min_revenue,
    formula: "LTM revenue",
    purpose: "Performance floor used in venture and growth debt, where EBITDA is not yet positive.",
    typical: "Set at 70% to 80% of plan.",
    flows: ["revenue"],
    balances: [],
    cureTarget: null,
  },
  min_ebitda: {
    ...METRIC_LABELS.min_ebitda,
    formula: "LTM adjusted EBITDA",
    purpose: "Earnings floor, common where leverage is low or for turnaround borrowers.",
    typical: "Set at 75% to 85% of plan.",
    flows: ["ebitda", "ebitda_addbacks"],
    balances: [],
    cureTarget: "ebitda",
  },
}

export const METRIC_LIST: MetricDef[] = Object.values(METRICS)

/** Display text for the covenant form, built on the server and passed as a prop. */
export function metricFormHints(): Record<MetricKey, MetricFormHint> {
  return Object.fromEntries(
    METRIC_LIST.map((m) => [m.key, { formula: m.formula, purpose: m.purpose, typical: m.typical, usesEbitda: m.flows.includes("ebitda"), curable: m.cureTarget !== null, ...(m.usuallyDiffers ? { usuallyDiffers: m.usuallyDiffers } : {}) }]),
  ) as Record<MetricKey, MetricFormHint>
}

export type MetricComputation = {
  value: number | null
  components: Component[]
  notes: string[]
  periodIds: string[]
  /** Set when the value can't be calculated. */
  missing: string | null
  /** A result that fails regardless of threshold (e.g. leverage on negative EBITDA). */
  forcedBreach: string | null
  /** A result that passes regardless of threshold (e.g. interest cover with no interest). */
  forcedPass: string | null
  /** Inputs for the cushion calculation. */
  cushion: { label: string; amount: number; pctOfBase: number | null } | null
  projected: boolean
}

/** Where a cure is applied: the metric's own target, or net debt for a debt cure on leverage (COV-02). */
export type CureApplication = NonNullable<MetricDef["cureTarget"]> | "net_debt"

type Ctx = {
  periods: FinancialPeriod[]
  testDate: string
  threshold: number
  cure: { target: CureApplication; amount: number } | null
  /**
   * Deemed EBITDA from equity cures on earlier test dates whose cured quarter is
   * still inside this test's twelve months (COV-01). Part of LTM EBITDA itself,
   * not a cure of this test.
   */
  deemedEbitda?: { testDate: string; amount: number }[]
  /** The agreement's own EBITDA definition, when recorded (F12). */
  definition?: EbitdaDefinition | null
  /** Closing date from which finance charges are annualised (COV-27). */
  annualiseFrom?: string | null
  /** Fixed charge cover only: how rent and leases sit in the figures (COV-39). */
  leaseBasis?: LeaseBasis | null
}

/**
 * How the twelve months are built when the facility closed inside them
 * (COV-27). "finance": EBITDA and other flows are the plain twelve-month sums;
 * interest and scheduled principal are the figures since closing, annualised.
 * "all": there are no figures before closing (a new company), so every flow is
 * the figure since closing, annualised.
 */
export type Annualisation = { scope: "finance" | "all"; since: string; months: number; factor: number; periods: FinancialPeriod[]; straddles: FinancialPeriod | null }

const FINANCE_FLOWS: ReadonlySet<FlowField> = new Set(["interest_expense", "scheduled_principal"])

/**
 * Months from the closing date (the facility in place from the start of that
 * day) to the end of the test date's month, to the day (COV-R9-02): closing on
 * 15 Feb is half of February, so 15 Feb to 31 Mar is 1.5 months. A closing on
 * the first of a month gives whole months, as before.
 */
export function monthsSinceClosing(since: string, testDate: string): number {
  const [y, m, d] = since.split("-").map(Number)
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return monthIndex(testDate) - monthIndex(since) + (daysInMonth - d + 1) / daysInMonth
}

export function annualisation(periods: FinancialPeriod[], testDate: string, since: string | null | undefined): Annualisation | null {
  if (!since || !/^\d{4}-\d{2}-\d{2}$/.test(since) || testDate < since) return null
  // Every test whose twelve months start before closing is annualised, over the
  // time since closing (LMA: Finance Charges from the Closing Date to the Test
  // Date, annualised), not over the length of the periods (COV-R9-02).
  const months = monthsSinceClosing(since, testDate)
  if (months <= 0 || months >= 12 - 1e-9) return null
  const sel = selectLtmPeriods(periods, testDate)
  const closeIdx = monthIndex(since)
  const closeDay = Number(since.slice(8, 10))
  const startsBefore = (p: FinancialPeriod) => {
    const start = monthIndex(p.periodEnd) - p.periodMonths + 1
    return start < closeIdx || (start === closeIdx && closeDay > 1)
  }
  // A period ending on the closing date itself is pre-closing.
  if (!sel.gapAt) {
    const post = sel.chosen.filter((p) => p.periodEnd > since)
    if (!post.length) return null
    return { scope: "finance", since, months, factor: 12 / months, periods: post, straddles: post.find(startsBefore) ?? null }
  }
  // Nothing before closing: build the twelve months from the figures since then.
  if (monthIndex(sel.gapAt) >= closeIdx || !sel.chosen.length || sel.chosen.some((p) => p.periodEnd <= since)) return null
  return { scope: "all", since, months, factor: 12 / months, periods: sel.chosen, straddles: sel.chosen.find(startsBefore) ?? null }
}

/** "3" or "10.5": months since closing as shown on the calculation. */
function monthsText(m: number): string {
  return Number.isInteger(Math.round(m * 1000) / 1000) ? String(Math.round(m)) : (Math.round(m * 10) / 10).toFixed(1)
}

function finish(partial: Partial<MetricComputation>): MetricComputation {
  return {
    value: null,
    components: [],
    notes: [],
    periodIds: [],
    missing: null,
    forcedBreach: null,
    forcedPass: null,
    cushion: null,
    projected: false,
    ...partial,
  }
}

type DeemedApplied = { period: FinancialPeriod; entry: DeemedEbitda; reported: number | null | undefined; droppedAdjustments: number }

/**
 * Replaces the EBITDA of each three-month period the agreement fixes (COV-42)
 * with the deemed figure. The deemed figure is that quarter's whole EBITDA, so
 * the quarter's own adjustments drop out; it is not an add-back, so no cap
 * applies to it, and it is part of the cap base.
 */
export function applyDeemedEbitda(periods: FinancialPeriod[], schedule: DeemedEbitda[] | undefined): { periods: FinancialPeriod[]; applied: DeemedApplied[] } {
  if (!schedule?.length) return { periods, applied: [] }
  const applied: DeemedApplied[] = []
  const out = periods.map((p) => {
    const entry = p.periodMonths === 3 ? schedule.find((d) => d.periodEnd === p.periodEnd) : undefined
    if (!entry) return p
    applied.push({ period: p, entry, reported: p.values.ebitda, droppedAdjustments: (p.adjustments ?? []).length + (p.values.ebitda_addbacks ? 1 : 0) })
    return { ...p, values: { ...p.values, ebitda: entry.amount, ebitda_addbacks: null }, adjustments: [] }
  })
  return { periods: out, applied }
}

/** Computes one covenant metric at a test date from the borrower's periods. */
export function computeMetric(def: MetricDef, input: Ctx): MetricComputation {
  const deemed = def.flows.includes("ebitda") ? applyDeemedEbitda(input.periods, input.definition?.deemedEbitda) : { periods: input.periods, applied: [] as DeemedApplied[] }
  const ctx: Ctx = deemed.applied.length ? { ...input, periods: deemed.periods } : input
  const notes: string[] = []
  const components: Component[] = []
  const used = new Map<string, FinancialPeriod>()
  let missing: string | null = null

  const ann = annualisation(ctx.periods, ctx.testDate, ctx.annualiseFrom)
  const flows: Partial<Record<FlowField, number>> = {}
  const annualised = new Set<FlowField>()
  // Sum of a flow over the periods since closing, annualised (COV-27).
  const sinceClosing = (f: FlowField): { value: number | null; missing: string | null } => {
    let t = 0
    for (const p of ann!.periods) {
      used.set(p.id, p)
      const v = p.values[f]
      if (f === "ebitda_addbacks") {
        t += typeof v === "number" && Number.isFinite(v) ? v : 0
        continue
      }
      if (v === null || v === undefined || !Number.isFinite(v)) return { value: null, missing: `${fieldLabel(f)} is blank for the period ending ${readableDate(p.periodEnd)}.` }
      t += v
    }
    return { value: t * ann!.factor, missing: null }
  }
  for (const f of def.flows) {
    if (ann && (ann.scope === "all" || FINANCE_FLOWS.has(f))) {
      const r = sinceClosing(f)
      if (r.value === null) {
        missing = missing ?? r.missing
        continue
      }
      flows[f] = r.value
      if (f !== "ebitda_addbacks") annualised.add(f)
      continue
    }
    if (f === "ebitda_addbacks") {
      // Blank adjustments mean none were claimed for that period.
      const sel = selectLtmPeriods(ctx.periods, ctx.testDate)
      if (!sel.gapAt) {
        flows[f] = sel.chosen.reduce((sum, p) => {
          const v = p.values.ebitda_addbacks
          return sum + (typeof v === "number" && Number.isFinite(v) ? v : 0)
        }, 0)
      }
      continue
    }
    const r = ltm(ctx.periods, ctx.testDate, f)
    for (const p of r.periods) used.set(p.id, p)
    if (r.value === null) {
      missing = missing ?? r.missing
      continue
    }
    if (r.mixedLengths && !notes.some((n) => n.startsWith("LTM built"))) notes.push("LTM built from periods of different lengths.")
    flows[f] = r.value
  }
  if (ann && annualised.size) {
    const what = ann.scope === "all" ? "Every twelve-month figure" : [...annualised].map((f) => fieldLabel(f).toLowerCase()).join(" and ").replace(/^./, (c) => c.toUpperCase())
    const m = monthsText(ann.months)
    notes.push(
      `${what} ${ann.scope !== "all" && annualised.size > 1 ? "are" : "is"} annualised from the closing date (${readableDate(ann.since)}): ${m} month${m === "1" ? "" : "s"} since closing × 12/${m}${ann.scope === "all" ? ", as there are no figures before closing" : ", so the twelve months don't mix in the capital structure before closing"}.`,
    )
    if (ann.straddles) notes.push(`The period ending ${readableDate(ann.straddles.periodEnd)} starts before the closing date. Its ${[...annualised].map((f) => fieldLabel(f).toLowerCase()).join(" and ") || "figures"} must be the amounts since closing only; the annualisation counts only the time since closing.`)
  }
  // Label for a flow on the calculation: LTM, or since closing and annualised.
  const flowLabel = (f: FlowField, ltmLabel: string) => (annualised.has(f) ? `${ltmLabel.replace(/^LTM /, "").replace(/^./, (c) => c.toUpperCase())} since closing, annualised (× 12/${monthsText(ann!.months)})` : ltmLabel)
  const balances: Partial<Record<BalanceField, number>> = {}
  for (const b of def.balances) {
    const r = pointBalance(ctx.periods, ctx.testDate, b)
    if (r.period) used.set(r.period.id, r.period)
    if (r.value === null) {
      missing = missing ?? r.missing
      continue
    }
    balances[b] = r.value
  }

  const periodIds = [...used.keys()]
  const projected = [...used.values()].some((p) => p.isProjection)
  if (missing) return finish({ missing, notes, periodIds, projected })

  const cureAmt = ctx.cure?.amount ?? 0
  let ebitda = 0
  if (def.flows.includes("ebitda")) {
    const chosen = ann?.scope === "all" ? ann.periods : selectLtmPeriods(ctx.periods, ctx.testDate).chosen
    const bridge = ebitdaBridge(chosen, flows.ebitda ?? 0, ctx.definition, { testDateAdjustments: testDateClaims(ctx.periods, chosen, ctx.testDate), scale: ann?.scope === "all" ? ann.factor : 1 })
    components.push(...bridge.components)
    notes.push(...bridge.notes)
    // COV-42: deemed EBITDA for pre-closing quarters inside these twelve months.
    const inLtm = deemed.applied.filter((d) => chosen.some((p) => p.id === d.period.id))
    if (inLtm.length) {
      const first = components.find((c) => c.label === "LTM EBITDA (reported)")
      if (first) first.label = `LTM EBITDA (reported, with the EBITDA the agreement fixes for ${inLtm.length} quarter${inLtm.length === 1 ? "" : "s"} before closing)`
      for (const d of inLtm) {
        const was = typeof d.reported === "number" && Number.isFinite(d.reported) ? `$${Math.round(d.reported).toLocaleString("en-US")} reported` : "no reported figure"
        const ref = d.entry.reference ? ` (${d.entry.reference})` : ctx.definition?.clauseReference ? ` (${ctx.definition.clauseReference})` : ""
        notes.push(`EBITDA for the quarter to ${readableDate(d.entry.periodEnd)} is the $${Math.round(d.entry.amount).toLocaleString("en-US")} the agreement fixes${ref}, in place of ${was}. Being a fixed figure, not an add-back, it is outside the add-back caps${d.droppedAdjustments ? "; that quarter's own adjustments are left out" : ""}.`)
      }
    }
    const testIdx = monthIndex(ctx.testDate)
    for (const e of input.definition?.deemedEbitda ?? []) {
      const idx = monthIndex(e.periodEnd)
      if (idx > testIdx || idx <= testIdx - 12 || deemed.applied.some((d) => d.entry === e)) continue
      notes.push(`The EBITDA the agreement fixes for the quarter to ${readableDate(e.periodEnd)} isn't applied: no three-month period ending on that date is stored. Enter that quarter as one three-month period.`)
    }
    ebitda = bridge.reported + bridge.adjustments
    for (const d of ctx.deemedEbitda ?? []) {
      if (!Number.isFinite(d.amount) || d.amount === 0) continue
      components.push({ label: `Deemed EBITDA from equity cure dated ${readableDate(d.testDate)}`, value: d.amount })
      ebitda += d.amount
    }
    if (ctx.cure?.target === "ebitda" && cureAmt) {
      components.push({ label: "Equity cure (deemed EBITDA)", value: cureAmt })
      ebitda += cureAmt
    }
    components.push({ label: "LTM adjusted EBITDA", value: ebitda })
  }

  const t = ctx.threshold
  switch (def.key) {
    case "net_leverage":
    case "total_leverage": {
      const debt = balances.total_debt ?? 0
      // A sign flip must never read as "no debt" and pass the test.
      if (debt < 0) return finish({ missing: "Total debt is negative. Check the sign: debt is a balance owed and is entered as a positive number.", notes, periodIds, projected })
      const heldCash = def.key === "net_leverage" ? (balances.cash ?? 0) : 0
      // COV-R3-03: an equity cure counted as deemed EBITDA at a later test is
      // disregarded in cash for that test (the usual no-double-counting wording),
      // so the same money doesn't both raise EBITDA and lower net debt.
      const carriedCure = def.key === "net_leverage" ? (ctx.deemedEbitda ?? []).reduce((a, d) => a + (Number.isFinite(d.amount) && d.amount > 0 ? d.amount : 0), 0) : 0
      const cureCashExcluded = Math.min(Math.max(heldCash, 0), carriedCure)
      const netting = nettableCash(heldCash - cureCashExcluded, ctx.definition)
      const cash = netting.cash
      // A debt cure (COV-02): the cure cash is applied to reduce net debt (net
      // leverage) or to prepay debt (total leverage), for this test only.
      const debtCure = ctx.cure?.target === "net_debt" && cureAmt ? cureAmt : 0
      const netDebt = debt - cash - debtCure
      components.unshift({ label: "Total debt", value: debt, field: "total_debt", basis: "point" })
      if (def.key === "net_leverage") {
        let at = 1
        if (cureCashExcluded > 0) {
          components.splice(at++, 0, { label: "Cash held", value: heldCash, field: "cash", basis: "point" }, { label: "Less equity cure already counted as EBITDA", value: -cureCashExcluded })
          notes.push(`$${Math.round(cureCashExcluded).toLocaleString("en-US")} of cash is equity cure money already counted as deemed EBITDA at this test, so it isn't netted against debt as well.`)
          at++
        }
        components.splice(at++, 0, { label: netting.capped ? "Cash (netting capped by the agreement)" : cureCashExcluded > 0 ? "Cash netted against debt" : "Cash", value: cash, ...(cureCashExcluded > 0 ? {} : { field: "cash" as const, basis: "point" as const }) })
        if (debtCure) components.splice(at++, 0, { label: "Equity cure applied to net debt", value: -debtCure })
        components.splice(at, 0, { label: "Net debt", value: netDebt })
        if (netting.capped) notes.push(`Cash held is $${Math.round(heldCash - cureCashExcluded).toLocaleString("en-US")}; the agreement lets only $${Math.round(cash).toLocaleString("en-US")} be netted against debt.`)
      } else if (debtCure) {
        components.splice(1, 0, { label: "Equity cure applied to repay debt", value: -debtCure }, { label: "Debt after the cure", value: netDebt })
      }
      if (netDebt <= 0) {
        return finish({ value: 0, components, notes: [...notes, "Cash exceeds debt, so net debt is nil."], periodIds, forcedPass: "No net debt.", projected })
      }
      if (ebitda <= 0) {
        return finish({ value: null, components, notes, periodIds, forcedBreach: "Adjusted EBITDA is zero or negative, so the leverage test can't be met.", projected })
      }
      const value = netDebt / ebitda
      const minEbitda = netDebt / t
      return finish({
        value,
        components,
        notes,
        periodIds,
        projected,
        cushion: { label: "EBITDA can fall by", amount: ebitda - minEbitda, pctOfBase: (ebitda - minEbitda) / ebitda },
      })
    }
    case "interest_cover": {
      const interest = flows.interest_expense ?? 0
      components.push({ label: flowLabel("interest_expense", "LTM interest expense"), value: interest, field: "interest_expense", basis: "ltm" })
      // Negative interest is nearly always a sign flip in the export; passing the
      // test on it would hide a real result, so the test waits for the figure.
      if (interest < 0) return finish({ missing: "Interest expense is negative over the twelve months. Check the sign: interest expense is entered as a positive number.", notes, periodIds, projected })
      if (interest === 0) return finish({ value: null, components, notes, periodIds, forcedPass: "No interest expense in the period.", projected })
      const value = ebitda / interest
      const need = t * interest
      return finish({
        value,
        components,
        notes,
        periodIds,
        projected,
        cushion: { label: "EBITDA can fall by", amount: ebitda - need, pctOfBase: ebitda > 0 ? (ebitda - need) / ebitda : null },
      })
    }
    case "dscr":
    case "fccr": {
      // Negative taxes or capex (a refund, a disposal, or a sign flip) would add
      // to cash flow available. They are counted as nil, which can only make
      // the result more conservative, and a note says so.
      const rawTaxes = flows.taxes_paid ?? 0
      const rawCapex = flows.capex ?? 0
      const taxes = Math.max(rawTaxes, 0)
      const capex = Math.max(rawCapex, 0)
      const interest = flows.interest_expense ?? 0
      const principal = flows.scheduled_principal ?? 0
      const leases = def.key === "fccr" ? (flows.lease_payments ?? 0) : 0
      // COV-39: rent is counted once. EBITDAR basis (EBITDA after rent, frozen GAAP):
      // rent is added back to cash flow and counted as a fixed charge. IFRS 16
      // basis (EBITDA before lease costs, lease interest inside interest): the lease
      // payments line holds the principal element only.
      const basis = def.key === "fccr" ? (ctx.leaseBasis ?? null) : null
      const rentAddBack = basis === "ebitdar" && leases > 0 ? leases : 0
      const cfads = ebitda + rentAddBack - taxes - capex
      const negService = [["Interest", interest], ["Scheduled principal", principal], ["Lease payments", leases]].filter(([, v]) => (v as number) < 0).map(([l]) => l)
      if (negService.length) return finish({ missing: `${negService.join(" and ")} ${negService.length === 1 ? "is" : "are"} negative over the twelve months. Check the sign: debt service is entered as positive numbers.`, notes, periodIds, projected })
      const service = interest + principal + leases
      if (rentAddBack) components.push({ label: "LTM rent added back (EBITDAR)", value: rentAddBack, field: "lease_payments", basis: "ltm" })
      components.push({ label: "LTM cash taxes", value: -taxes, field: "taxes_paid", basis: "ltm" })
      components.push({ label: "LTM capex", value: -capex, field: "capex", basis: "ltm" })
      components.push({ label: "Cash flow available", value: cfads })
      components.push({ label: flowLabel("interest_expense", "LTM interest"), value: interest, field: "interest_expense", basis: "ltm" })
      components.push({ label: flowLabel("scheduled_principal", "LTM scheduled principal"), value: principal, field: "scheduled_principal", basis: "ltm" })
      if (def.key === "fccr") components.push({ label: basis === "ebitdar" ? "LTM rent" : basis === "ifrs16" ? "LTM lease principal (lease interest is in interest)" : "LTM lease payments", value: leases, field: "lease_payments", basis: "ltm" })
      if (def.key === "fccr" && basis === "ebitdar") notes.push("EBITDAR basis: EBITDA is stated after rent, so rent is added back to cash flow and counted once as a fixed charge.")
      if (def.key === "fccr" && basis === "ifrs16") notes.push("IFRS 16 basis: EBITDA is before lease costs and lease interest is inside interest, so only the principal element of lease payments is a further fixed charge. Enter lease payments as the principal element.")
      if (def.key === "fccr" && basis === null && leases > 0) notes.push("The lease basis isn't set on this covenant, so lease payments are counted as a fixed charge with nothing added back. If EBITDA is stated after rent, choose the EBITDAR basis; under IFRS 16, enter only the principal element of lease payments.")
      components.push({ label: def.key === "fccr" ? "Fixed charges" : "Debt service", value: service })
      if (rawCapex < 0 || rawTaxes < 0) notes.push(`${rawCapex < 0 && rawTaxes < 0 ? "Capex and taxes are" : rawCapex < 0 ? "Capex is" : "Taxes are"} negative over the twelve months, so ${rawCapex < 0 && rawTaxes < 0 ? "they are" : "it is"} counted as nil here. Enter cash outflows as positive numbers.`)
      if (service <= 0) return finish({ value: null, components, notes, periodIds, forcedPass: "No debt service in the period.", projected })
      const value = cfads / service
      const need = t * service
      return finish({
        value,
        components,
        notes,
        periodIds,
        projected,
        cushion: { label: "Cash flow available can fall by", amount: cfads - need, pctOfBase: cfads > 0 ? (cfads - need) / cfads : null },
      })
    }
    case "current_ratio": {
      let ca = balances.current_assets ?? 0
      const cl = balances.current_liabilities ?? 0
      components.push({ label: "Current assets", value: ca, field: "current_assets", basis: "point" })
      if (ctx.cure?.target === "current_assets" && cureAmt) {
        components.push({ label: "Equity cure (cash injected)", value: cureAmt })
        ca += cureAmt
      }
      components.push({ label: "Current liabilities", value: cl, field: "current_liabilities", basis: "point" })
      if (cl < 0) return finish({ missing: "Current liabilities are negative. Check the sign: enter them as a positive number.", notes, periodIds, projected })
      if (ca < 0) return finish({ missing: "Current assets are negative. Check the sign: enter them as a positive number.", notes, periodIds, projected })
      if (cl === 0) return finish({ value: null, components, notes, periodIds, forcedPass: "No current liabilities.", projected })
      const value = ca / cl
      return finish({
        value,
        components,
        notes,
        periodIds,
        projected,
        cushion: { label: "Current assets can fall by", amount: ca - t * cl, pctOfBase: ca > 0 ? (ca - t * cl) / ca : null },
      })
    }
    case "gearing": {
      const debt = balances.total_debt ?? 0
      if (debt < 0) return finish({ missing: "Total debt is negative. Check the sign: debt is entered as a positive number.", notes, periodIds, projected })
      let equity = balances.total_equity ?? 0
      components.push({ label: "Total debt", value: debt, field: "total_debt", basis: "point" })
      components.push({ label: "Total equity", value: equity, field: "total_equity", basis: "point" })
      if (ctx.cure?.target === "equity" && cureAmt) {
        components.push({ label: "Equity cure", value: cureAmt })
        equity += cureAmt
      }
      if (equity <= 0) return finish({ value: null, components, notes, periodIds, forcedBreach: "Equity is zero or negative, so the gearing test can't be met.", projected })
      const value = debt / equity
      const minEquity = debt / t
      return finish({ value, components, notes, periodIds, projected, cushion: { label: "Equity can fall by", amount: equity - minEquity, pctOfBase: (equity - minEquity) / equity } })
    }
    case "min_liquidity":
    case "min_net_worth":
    case "min_tangible_net_worth": {
      let value: number
      let label: string
      if (def.key === "min_liquidity") {
        value = balances.cash ?? 0
        label = "Cash"
        components.push({ label: "Cash", value, field: "cash", basis: "point" })
      } else {
        const equity = balances.total_equity ?? 0
        components.push({ label: "Total equity", value: equity, field: "total_equity", basis: "point" })
        if (def.key === "min_tangible_net_worth") {
          const intang = balances.intangible_assets ?? 0
          if (intang < 0) return finish({ missing: "Intangible assets are negative. Check the sign: they are deducted from equity and are entered as a positive number.", notes, periodIds, projected })
          components.push({ label: "Less intangibles and goodwill", value: -intang, field: "intangible_assets", basis: "point" })
          value = equity - intang
          label = "Tangible net worth"
        } else {
          value = equity
          label = "Net worth"
        }
      }
      if (ctx.cure && cureAmt && (ctx.cure.target === "cash" || ctx.cure.target === "equity")) {
        components.push({ label: "Equity cure", value: cureAmt })
        value += cureAmt
      }
      // A total line only adds information when something was added or taken away.
      if (components.length > 1) components.push({ label, value })
      return finish({ value, components, notes, periodIds, projected, cushion: { label: `${label} can fall by`, amount: value - t, pctOfBase: value > 0 ? (value - t) / value : null } })
    }
    case "max_capex": {
      const capex = flows.capex ?? 0
      components.push({ label: "LTM capex", value: capex, field: "capex", basis: "ltm" })
      return finish({ value: capex, components, notes, periodIds, projected, cushion: { label: "Capex can rise by", amount: t - capex, pctOfBase: t > 0 ? (t - capex) / t : null } })
    }
    case "min_revenue": {
      const revenue = flows.revenue ?? 0
      components.push({ label: "LTM revenue", value: revenue, field: "revenue", basis: "ltm" })
      return finish({ value: revenue, components, notes, periodIds, projected, cushion: { label: "Revenue can fall by", amount: revenue - t, pctOfBase: revenue > 0 ? (revenue - t) / revenue : null } })
    }
    case "min_ebitda": {
      return finish({ value: ebitda, components, notes, periodIds, projected, cushion: { label: "EBITDA can fall by", amount: ebitda - t, pctOfBase: ebitda > 0 ? (ebitda - t) / ebitda : null } })
    }
  }
}
