"use server"

import { track } from "@/lib/observability/track"

import { createHash } from "node:crypto"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { conversionIssue, parseBooksCurrency, rateText, toUsd } from "@/lib/covenants/cfo-currency"
import { METRICS } from "@/lib/covenants/metrics"
import { checkPeriod, requiredFields } from "@/lib/covenants/data-quality"
import { parseCsv, parseInputSheet, type Cell, type ParsedPeriod } from "@/lib/covenants/parse"
import { fieldLabel, readableDate, toMonthEnd } from "@/lib/covenants/periods"
import { FINANCIAL_FIELDS, type DataIssue, type FinancialField, type FinancialPeriod, type MetricKey } from "@/lib/covenants/types"
import { NO_SESSION, amount, date, dbMessage, longText, session, text, type ActionResult } from "@/lib/actions-util"
import { toPeriod, todayIso } from "@/lib/data"
import { buildCertificate, statementOf } from "@/lib/certificates"
import { canManage } from "@/lib/workspace"
import type { CovDb } from "@/lib/supabase/auth"
import { buildSample } from "@/lib/sample"
import { rateHit } from "@/lib/rate-limit"

const FACILITY_TYPES = ["term_loan", "revolver", "unitranche", "venture_debt", "bond", "other"]
const FREQUENCIES = ["monthly", "quarterly", "semi_annual", "annual"]

function refresh() {
  revalidatePath("/", "layout")
}

// ---------------------------------------------------------------------------
// Borrowers
// ---------------------------------------------------------------------------

/** The borrower that stands for the workspace's own company (borrower perspective). */
async function ensureOwnBorrower(db: CovDb, name: string): Promise<string | null> {
  const { data } = await db.from("cov_borrowers").select("id").eq("is_sample", false).order("created_at").limit(1)
  if (data && data[0]) return String(data[0].id)
  const { data: created, error } = await db.from("cov_borrowers").insert({ name }).select("id").single()
  if (error) {
    // Name taken by an earlier entry: reuse it.
    const { data: again } = await db.from("cov_borrowers").select("id").eq("name", name).limit(1)
    return again?.[0] ? String(again[0].id) : null
  }
  return String(created.id)
}

export async function saveBorrowerAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const id = text(fd, "id", 40)
  const name = text(fd, "name")
  const sector = text(fd, "sector", 80)
  if (!name) return { ok: false, message: "Enter the borrower's name." }
  const q = id
    ? s.db.from("cov_borrowers").update({ name, sector }).eq("id", id)
    : s.db.from("cov_borrowers").insert({ name, sector })
  const { error } = await q
  if (error) return { ok: false, message: error.code === "23505" ? "A borrower with that name already exists." : dbMessage(error) }
  refresh()
  return { ok: true, message: id ? "Borrower updated." : `${name} added.` }
}

/** Lender's internal grade and watchlist flag for one borrower (I11). Owners and admins only. */
export async function saveBorrowerRatingAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  if (!canManage(s.ctx)) return { ok: false, message: "Only the workspace owner or an admin can rate a borrower." }
  const id = text(fd, "id", 40)
  if (!id) return { ok: false, message: "Pick a borrower." }
  const raw = text(fd, "risk_rating", 2)
  const rating = raw ? Number(raw) : null
  if (rating !== null && !(Number.isInteger(rating) && rating >= 1 && rating <= 5)) return { ok: false, message: "Pick a rating from 1 to 5." }
  const onWatchlist = fd.get("on_watchlist") === "on"
  const reason = longText(fd, "watch_reason", 500)
  if (onWatchlist && !reason) return { ok: false, message: "Say why the borrower is on the watchlist; it is kept with the record." }
  const { error } = await s.db.from("cov_borrowers").update({ risk_rating: rating, on_watchlist: onWatchlist, watch_reason: reason }).eq("id", id)
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: onWatchlist ? "Rating saved; the borrower is on the watchlist." : "Rating saved." }
}

export async function deleteBorrowerAction(id: string): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  if (!canManage(s.ctx)) return { ok: false, message: "Only the workspace owner can delete a borrower." }
  const { error } = await s.db.from("cov_borrowers").delete().eq("id", id)
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: "Borrower, its facilities, covenants and inputs deleted." }
}

// ---------------------------------------------------------------------------
// Facilities
// ---------------------------------------------------------------------------

export async function saveFacilityAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const id = text(fd, "id", 40)
  const name = text(fd, "name")
  if (!name) return { ok: false, message: "Enter the facility name." }
  const type = String(fd.get("facility_type") ?? "term_loan")
  if (!FACILITY_TYPES.includes(type)) return { ok: false, message: "Choose the facility type." }
  const commitment = amount(fd, "commitment")
  const outstanding = amount(fd, "outstanding")
  for (const [label, r] of [["Commitment", commitment], ["Amount outstanding", outstanding]] as const) {
    if (r.error) return { ok: false, message: `${label}: ${r.error}.` }
    if (r.value !== null && r.value < 0) return { ok: false, message: `${label} can't be negative.` }
  }
  if (commitment.value !== null && outstanding.value !== null && outstanding.value > commitment.value) {
    return { ok: false, message: "Amount outstanding is higher than the commitment. Check both figures." }
  }
  const signed = date(fd, "signed_date")
  const maturity = date(fd, "maturity_date")
  if (signed && maturity && maturity <= signed) return { ok: false, message: "Maturity must be after the signing date." }
  const status = String(fd.get("status") ?? "active")
  if (!["active", "repaid", "in_default"].includes(status)) return { ok: false, message: "Choose the facility status." }
  const pik = amount(fd, "pik_rate_pct")
  if (pik.error) return { ok: false, message: `Payment-in-kind interest: ${pik.error}.` }
  if (pik.value !== null && (pik.value <= 0 || pik.value > 30)) return { ok: false, message: "Payment-in-kind interest must be more than 0% and at most 30% a year, or blank." }
  const dueRaw = String(fd.get("cert_due_days") ?? "").trim()
  const certDueDays = dueRaw ? Number(dueRaw) : null
  if (certDueDays !== null && (!Number.isInteger(certDueDays) || certDueDays < 1 || certDueDays > 365)) return { ok: false, message: "Certificate due must be a whole number of days from 1 to 365, or blank." }
  const pikCompounding = String(fd.get("pik_compounding") ?? "quarterly")
  if (!["monthly", "quarterly", "semi_annual", "annual"].includes(pikCompounding)) return { ok: false, message: "Choose how often payment-in-kind interest is added." }

  let borrowerId = text(fd, "borrower_id", 40)
  if (!borrowerId) {
    if (s.ctx.perspective === "lender") return { ok: false, message: "Choose the borrower." }
    borrowerId = await ensureOwnBorrower(s.db, s.ctx.clientName)
    if (!borrowerId) return { ok: false, message: "Couldn't set up the borrower record for your company." }
  }

  const row = {
    borrower_id: borrowerId,
    name,
    lender: text(fd, "lender"),
    facility_type: type,
    commitment: commitment.value,
    outstanding: outstanding.value,
    signed_date: signed,
    maturity_date: maturity,
    status,
    pik_rate_pct: pik.value,
    pik_compounding: pikCompounding,
    cert_due_days: certDueDays,
    notes: longText(fd, "notes"),
  }
  const res = id
    ? await s.db.from("cov_facilities").update(row).eq("id", id).select("id").single()
    : await s.db.from("cov_facilities").insert(row).select("id").single()
  if (res.error) return { ok: false, message: dbMessage(res.error) }
  refresh()
  if (!id) redirect(`/facilities/${res.data.id}`)
  return { ok: true, message: "Facility saved." }
}

export async function deleteFacilityAction(id: string): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  if (!canManage(s.ctx)) return { ok: false, message: "Only the workspace owner can delete a facility." }
  const { error } = await s.db.from("cov_facilities").delete().eq("id", id)
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: "Facility deleted." }
}

// ---------------------------------------------------------------------------
// Covenants
// ---------------------------------------------------------------------------

export async function saveCovenantAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const id = text(fd, "id", 40)
  const facilityId = text(fd, "facility_id", 40)
  if (!facilityId) return { ok: false, message: "Missing facility." }
  const metric = String(fd.get("metric") ?? "") as MetricKey
  const def = METRICS[metric]
  if (!def) return { ok: false, message: "Choose the covenant." }
  const threshold = amount(fd, "threshold")
  if (threshold.error || threshold.value === null) return { ok: false, message: "Enter the threshold as a number." }
  if (def.kind === "ratio" && (threshold.value <= 0 || threshold.value > 100)) return { ok: false, message: "A ratio threshold must be between 0 and 100 (for example 3.5)." }
  const frequency = String(fd.get("frequency") ?? "quarterly")
  if (!FREQUENCIES.includes(frequency)) return { ok: false, message: "Choose how often it is tested." }
  const first = date(fd, "first_test_date")
  if (!first) return { ok: false, message: "Enter the first test date." }

  // COV-40: frequency changes, lines of "YYYY-MM-DD, quarterly" (the first test
  // date under the new frequency).
  const FREQ_WORDS: Record<string, string> = { monthly: "monthly", quarterly: "quarterly", "semi-annual": "semi_annual", semi_annual: "semi_annual", "semi-annually": "semi_annual", "half-yearly": "semi_annual", "half yearly": "semi_annual", annual: "annual", annually: "annual", yearly: "annual" }
  const freqLines = String(fd.get("frequency_changes") ?? "").split(/\n+/).map((l) => l.trim()).filter(Boolean)
  if (freqLines.length > 6) return { ok: false, message: "Enter at most six changes of testing frequency." }
  const frequencyChanges: { from: string; frequency: string }[] = []
  for (const [i, line] of freqLines.entries()) {
    const m = line.match(/^(\d{4}-\d{2}-\d{2})\s*[,;:]\s*([a-z -]+)$/i)
    const f = m ? FREQ_WORDS[m[2].trim().toLowerCase()] : undefined
    if (!m || !f) return { ok: false, message: `Frequency change line ${i + 1} should read like "2026-09-30, quarterly" (monthly, quarterly, half-yearly or annually).` }
    const from = toMonthEnd(m[1])
    if (from <= toMonthEnd(first)) return { ok: false, message: `Frequency change line ${i + 1}: the date must be after the first test date.` }
    if (frequencyChanges.some((c) => c.from === from)) return { ok: false, message: `Frequency changes: ${from} is entered twice.` }
    frequencyChanges.push({ from, frequency: f })
  }
  frequencyChanges.sort((a, b) => a.from.localeCompare(b.from))

  // Step-downs: lines of "YYYY-MM-DD, threshold".
  const stepRaw = String(fd.get("step_downs") ?? "").trim()
  const stepDowns: { effective_from: string; threshold: number }[] = []
  for (const [i, line] of stepRaw.split(/\n+/).map((l) => l.trim()).filter(Boolean).entries()) {
    const m = line.match(/^(\d{4}-\d{2}-\d{2})\s*[,;:\s]\s*\$?(-?[\d,]+(?:\.\d+)?)x?$/i)
    if (!m) return { ok: false, message: `Step-down line ${i + 1} should read like "2027-06-30, 3.0".` }
    stepDowns.push({ effective_from: toMonthEnd(m[1]), threshold: Number(m[2].replace(/,/g, "")) })
  }
  const buffer = amount(fd, "watch_buffer_pct")
  if (buffer.error || (buffer.value !== null && (buffer.value < 1 || buffer.value > 50))) return { ok: false, message: "The watch buffer must be between 1% and 50%, or blank to use the workspace default." }
  const equityCure = fd.get("equity_cure_allowed") === "on"
  const maxCures = Number(fd.get("max_cures") ?? 0)
  if (equityCure && (!Number.isInteger(maxCures) || maxCures < 1 || maxCures > 10)) return { ok: false, message: "Enter how many equity cures the facility allows (1 to 10)." }
  // How the agreement applies a cure to a leverage covenant (COV-02).
  const cureTypeRaw = String(fd.get("cure_type") ?? "ebitda")
  if (!["ebitda", "debt"].includes(cureTypeRaw)) return { ok: false, message: "Choose how the agreement applies an equity cure." }
  const cureType = equityCure && (metric === "net_leverage" || metric === "total_leverage") ? cureTypeRaw : "ebitda"
  // COV-10: the agreement bars cures at consecutive test dates.
  const noConsecutive = equityCure && fd.get("no_consecutive_cures") === "on"
  // COV-27: closing date for annualised finance charges (only for covenants that use them).
  const usesFinance = metric === "interest_cover" || metric === "dscr" || metric === "fccr"
  const annualiseRaw = String(fd.get("annualise_from") ?? "").trim()
  const annualiseFrom = usesFinance && annualiseRaw ? date(fd, "annualise_from") : null
  if (usesFinance && annualiseRaw && !annualiseFrom) return { ok: false, message: "Enter the closing date as a date, or leave it blank." }
  // COV-R3-06: whether an EBITDA cure on a cash-flow covenant carries into later tests.
  const carryRaw = String(fd.get("cure_carry") ?? "carry")
  if (!["carry", "own_period"].includes(carryRaw)) return { ok: false, message: "Choose whether a cure counts in later tests." }
  const cureCarryForward = !(equityCure && usesFinance && carryRaw === "own_period")
  // COV-39: how rent and leases sit in the figures (fixed charge cover only).
  const leaseRaw = String(fd.get("lease_basis") ?? "")
  if (!["", "ebitdar", "ifrs16"].includes(leaseRaw)) return { ok: false, message: "Choose how rent and leases sit in the figures." }
  const leaseBasis = metric === "fccr" && leaseRaw ? leaseRaw : null

  const row = {
    facility_id: facilityId,
    metric,
    operator: def.operator,
    label: text(fd, "label", 120),
    threshold: threshold.value,
    step_downs: stepDowns.sort((a, b) => a.effective_from.localeCompare(b.effective_from)),
    frequency,
    first_test_date: toMonthEnd(first),
    frequency_changes: frequencyChanges,
    watch_buffer_pct: buffer.value,
    equity_cure_allowed: equityCure,
    max_cures: equityCure ? maxCures : 0,
    cure_type: cureType,
    no_consecutive_cures: noConsecutive,
    cure_carry_forward: cureCarryForward,
    lease_basis: leaseBasis,
    deemed_remedy: fd.get("deemed_remedy") === "on",
    annualise_from: annualiseFrom,
    definition: longText(fd, "definition", 4000),
    clause_reference: text(fd, "clause_reference", 120),
    active: fd.get("active") !== "off",
    definition_id: text(fd, "definition_id", 40),
  }
  const { error } = id ? await s.db.from("cov_covenants").update(row).eq("id", id) : await s.db.from("cov_covenants").insert(row)
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: id ? "Covenant updated. Every test has been recalculated." : `${row.label || def.name} added and tested.` }
}

export async function deleteCovenantAction(id: string): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const { error } = await s.db.from("cov_covenants").delete().eq("id", id)
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: "Covenant deleted." }
}

// ---------------------------------------------------------------------------
// Cures, waivers and resets
// ---------------------------------------------------------------------------

export async function saveCureAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const covenantId = text(fd, "covenant_id", 40)
  const testDate = date(fd, "test_date")
  const kind = String(fd.get("kind") ?? "")
  if (!covenantId || !testDate) return { ok: false, message: "Choose the test date." }
  if (!["equity_cure", "waiver", "threshold_reset"].includes(kind)) return { ok: false, message: "Choose what to record." }
  const amt = amount(fd, "amount")
  const reset = amount(fd, "reset_threshold")
  if (kind === "equity_cure") {
    if (toMonthEnd(testDate) > todayIso()) return { ok: false, message: "An equity cure can only be recorded for a test date that has passed. A waiver or threshold reset agreed in advance can be recorded now." }
    if (amt.error || !amt.value || amt.value <= 0) return { ok: false, message: "Enter the equity cure amount." }
    const { data: cov } = await s.db.from("cov_covenants").select("equity_cure_allowed, max_cures").eq("id", covenantId).maybeSingle()
    if (!cov?.equity_cure_allowed) return { ok: false, message: "This covenant doesn't allow equity cures. Edit the covenant first if the agreement does." }
    const { count } = await s.db.from("cov_cures").select("id", { count: "exact", head: true }).eq("covenant_id", covenantId).eq("kind", "equity_cure")
    if ((count ?? 0) >= Number(cov.max_cures ?? 0)) return { ok: false, message: `All ${cov.max_cures} permitted equity cures have been used.` }
  }
  if (kind === "threshold_reset" && (reset.error || reset.value === null)) return { ok: false, message: "Enter the reset threshold." }
  if (kind === "threshold_reset" && reset.value !== null && reset.value < 0) return { ok: false, message: "The reset threshold can't be negative." }
  const reference = text(fd, "reference", 200)
  if (kind !== "equity_cure" && !reference) return { ok: false, message: "Enter the reference (waiver letter or amendment) so the record can be traced." }
  const { error } = await s.db.from("cov_cures").insert({
    covenant_id: covenantId,
    test_date: toMonthEnd(testDate),
    kind,
    amount: kind === "equity_cure" ? amt.value : null,
    reset_threshold: kind === "threshold_reset" ? reset.value : null,
    reference,
    note: longText(fd, "note", 1000),
  })
  if (error) return { ok: false, message: error.code === "23505" ? "One of these is already recorded for that test date." : dbMessage(error) }
  refresh()
  return { ok: true, message: "Recorded. The test has been recalculated." }
}

export async function deleteCureAction(id: string): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const { error } = await s.db.from("cov_cures").delete().eq("id", id)
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: "Removed." }
}

// ---------------------------------------------------------------------------
// Reporting obligations (information undertakings)
// ---------------------------------------------------------------------------

export async function saveObligationAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const id = text(fd, "id", 40)
  const facilityId = text(fd, "facility_id", 40)
  if (!facilityId) return { ok: false, message: "Choose the facility." }
  const label = text(fd, "label", 120)
  if (!label) return { ok: false, message: "Enter what must be delivered, for example Quarterly management accounts." }
  const frequency = String(fd.get("frequency") ?? "")
  if (!FREQUENCIES.includes(frequency)) return { ok: false, message: "Choose how often it is due." }
  const first = date(fd, "first_period_end")
  if (!first) return { ok: false, message: "Enter the first period end it applies to." }
  const dueRaw = String(fd.get("due_days") ?? "").trim()
  const dueDays = Number(dueRaw)
  if (!dueRaw || !Number.isInteger(dueDays) || dueDays < 1 || dueDays > 365) return { ok: false, message: "Due must be a whole number of days from 1 to 365 after each period end." }
  const row = {
    facility_id: facilityId,
    label,
    frequency,
    first_period_end: toMonthEnd(first),
    due_days: dueDays,
    clause_reference: text(fd, "clause_reference", 120),
    active: id ? fd.get("active") === "on" : true,
  }
  const res = id ? await s.db.from("cov_obligations").update(row).eq("id", id) : await s.db.from("cov_obligations").insert(row)
  if (res.error) return { ok: false, message: dbMessage(res.error) }
  refresh()
  return { ok: true, message: id ? "Obligation saved." : "Obligation added. Due dates are worked out from each period end." }
}

export async function deleteObligationAction(id: string): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  if (!canManage(s.ctx)) return { ok: false, message: "Only the workspace owner or an admin can delete an obligation. Untick Active to stop tracking it." }
  const { error } = await s.db.from("cov_obligations").delete().eq("id", id)
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: "Obligation deleted." }
}

export async function recordDeliveryAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const obligationId = text(fd, "obligation_id", 40)
  const periodEnd = date(fd, "period_end")
  const deliveredOn = date(fd, "delivered_on")
  if (!obligationId || !periodEnd) return { ok: false, message: "Choose the period." }
  if (!deliveredOn) return { ok: false, message: "Enter the date it was delivered." }
  if (deliveredOn > todayIso()) return { ok: false, message: "The delivery date can't be in the future." }
  if (deliveredOn < periodEnd) return { ok: false, message: "The delivery date is before the period end. Check the date." }
  const { error } = await s.db.from("cov_obligation_deliveries").insert({ obligation_id: obligationId, period_end: periodEnd, delivered_on: deliveredOn, note: longText(fd, "note", 500) })
  if (error) return { ok: false, message: error.code === "23505" ? "A delivery is already recorded for that period." : dbMessage(error) }
  refresh()
  return { ok: true, message: "Delivery recorded." }
}

export async function deleteDeliveryAction(id: string): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const { error } = await s.db.from("cov_obligation_deliveries").delete().eq("id", id)
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: "Delivery removed." }
}

// ---------------------------------------------------------------------------
// Financial inputs
// ---------------------------------------------------------------------------

async function borrowerCovenants(db: CovDb, borrowerId: string) {
  const { data: facs } = await db.from("cov_facilities").select("id").eq("borrower_id", borrowerId)
  const ids = (facs ?? []).map((f) => String(f.id))
  if (ids.length === 0) return []
  const { data } = await db.from("cov_covenants").select("metric, active").in("facility_id", ids)
  return (data ?? []).map((c) => ({ metric: c.metric as MetricKey, active: c.active !== false }))
}

async function resolveBorrower(s: NonNullable<Awaited<ReturnType<typeof session>>>, fd: FormData): Promise<string | null> {
  const id = text(fd, "borrower_id", 40)
  if (id) return id
  if (s.ctx.perspective === "lender") return null
  return ensureOwnBorrower(s.db, s.ctx.clientName)
}

export async function savePeriodAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const id = text(fd, "id", 40)
  const borrowerId = await resolveBorrower(s, fd)
  if (!borrowerId) return { ok: false, message: "Choose the borrower." }
  const periodEnd = date(fd, "period_end")
  if (!periodEnd) return { ok: false, message: "Enter the period end date." }
  const months = Number(fd.get("period_months"))
  if (![1, 3, 6, 12].includes(months)) return { ok: false, message: "Choose the period length." }
  const values: Partial<Record<FinancialField, number | null>> = {}
  const errors: string[] = []
  for (const f of FINANCIAL_FIELDS) {
    const r = amount(fd, f)
    if (r.error) errors.push(`${fieldLabel(f)}: ${r.error}`)
    values[f] = r.value
  }
  if (errors.length) return { ok: false, message: "Some figures aren't numbers. Nothing was saved.", details: errors }
  if (FINANCIAL_FIELDS.every((f) => values[f] === null)) return { ok: false, message: "Enter at least one figure." }

  const isProjection = fd.get("is_projection") === "on"
  const end = toMonthEnd(periodEnd)
  const covs = await borrowerCovenants(s.db, borrowerId)
  const { data: others } = await s.db.from("cov_financials").select("*").eq("borrower_id", borrowerId)
  const draft: FinancialPeriod = { id: id ?? "new", borrowerId, periodEnd: end, periodMonths: months as 1 | 3 | 6 | 12, isProjection, values, source: "manual", issues: [], reviewedAt: null }
  const issues = checkPeriod(draft, [...(others ?? []).map(toPeriod).filter((p) => p.id !== id), draft], requiredFields(covs))

  const row = {
    borrower_id: borrowerId,
    period_end: end,
    period_months: months,
    is_projection: isProjection,
    ...values,
    source: "manual",
    source_detail: "Entered in the app",
    issues,
    // Any change needs a fresh review.
    reviewed_by: null,
    reviewed_at: null,
    review_note: null,
  }
  const { error } = id ? await s.db.from("cov_financials").update(row).eq("id", id) : await s.db.from("cov_financials").insert(row)
  if (error) return { ok: false, message: error.code === "23505" ? "That borrower already has a period of this length ending on that date. Edit it instead." : dbMessage(error) }
  refresh()
  const warnings = issues.filter((i) => i.severity === "warning")
  const warn = warnings.length
  return warn
    ? { ok: true, message: `Saved with ${warn} point${warn === 1 ? "" : "s"} to review on Financial inputs.`, details: warnings.map((i) => i.message) }
    : { ok: true, message: "Saved. No issues found." }
}

export async function deletePeriodAction(id: string): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const { error } = await s.db.from("cov_financials").delete().eq("id", id)
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: "Period deleted." }
}

export async function reviewPeriodAction(id: string, note: string): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const clean = note.trim().slice(0, 1000)
  if (clean.length < 3) return { ok: false, message: "Add a short note on what you checked, so the review can be traced." }
  // The database records the reviewer as the signed-in user (COV-03).
  const { error } = await s.db.rpc("cov_financials_review", { p_id: id, p_note: clean })
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: "Marked as reviewed." }
}

async function storeParsed(
  s: NonNullable<Awaited<ReturnType<typeof session>>>,
  borrowerId: string,
  parsed: ParsedPeriod[],
  source: "upload" | "cfo_suite",
  sourceDetail: string,
  replace: boolean,
  extraIssues: Map<string, DataIssue[]> = new Map(),
  fileSha256: string | null = null,
): Promise<ActionResult> {
  const { data: existingRows } = await s.db.from("cov_financials").select("*").eq("borrower_id", borrowerId)
  const existing = (existingRows ?? []).map(toPeriod)
  const key = (e: string, m: number) => `${e}|${m}`
  const existingKeys = new Map(existing.map((p) => [key(p.periodEnd, p.periodMonths), p]))
  const clashes = parsed.filter((p) => existingKeys.has(key(p.periodEnd, p.periodMonths)))
  if (clashes.length && !replace) {
    return {
      ok: false,
      message: `${clashes.length} period${clashes.length === 1 ? " is" : "s are"} already stored. Tick "Replace existing periods" to overwrite ${clashes.length === 1 ? "it" : "them"}, or remove ${clashes.length === 1 ? "it" : "them"} from the file.`,
      details: clashes.map((p) => `${p.periodMonths} months to ${readableDate(p.periodEnd)}`),
    }
  }
  const covs = await borrowerCovenants(s.db, borrowerId)
  const required = requiredFields(covs)
  const drafts: FinancialPeriod[] = parsed.map((p, i) => ({
    id: existingKeys.get(key(p.periodEnd, p.periodMonths))?.id ?? `new-${i}`,
    borrowerId,
    periodEnd: p.periodEnd,
    periodMonths: p.periodMonths,
    isProjection: p.isProjection,
    values: p.values,
    source,
    issues: [],
    reviewedAt: null,
  }))
  const merged = [...existing.filter((e) => !drafts.some((d) => d.id === e.id)), ...drafts]
  const rows = drafts.map((d) => {
    const values: Partial<Record<FinancialField, number | null>> = {}
    for (const f of FINANCIAL_FIELDS) values[f] = d.values[f] ?? null
    return {
      borrower_id: borrowerId,
      period_end: d.periodEnd,
      period_months: d.periodMonths,
      is_projection: d.isProjection,
      ...values,
      source,
      source_detail: sourceDetail.slice(0, 200),
      // The database requires the uploaded file's fingerprint on "uploaded file"
      // figures, which are graded as documented (COV-R3-02).
      source_sha256: source === "upload" ? fileSha256 : null,
      issues: [...(extraIssues.get(key(d.periodEnd, d.periodMonths)) ?? []), ...checkPeriod(d, merged, required)],
      reviewed_by: null,
      reviewed_at: null,
      review_note: null,
    }
  })
  const { error } = await s.db.from("cov_financials").upsert(rows, { onConflict: "borrower_id,period_end,period_months" })
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  const warnings = rows.reduce((n, r) => n + r.issues.filter((i) => i.severity === "warning").length, 0)
  return {
    ok: true,
    message: `${rows.length} period${rows.length === 1 ? "" : "s"} imported${clashes.length ? ` (${clashes.length} replaced)` : ""}. ${warnings ? `${warnings} point${warnings === 1 ? "" : "s"} to review before certificates can be approved.` : "No issues found."}`,
  }
}

async function readSheet(file: File): Promise<Cell[][]> {
  const name = file.name.toLowerCase()
  if (name.endsWith(".csv")) return parseCsv(await file.text())
  if (!name.endsWith(".xlsx")) throw new Error("Upload the template as .xlsx or .csv.")
  const ExcelJS = (await import("exceljs")).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const ws = wb.worksheets.find((w) => w.name.toLowerCase().includes("input")) ?? wb.worksheets[0]
  if (!ws) throw new Error("The workbook has no sheets.")
  const rows: Cell[][] = []
  ws.eachRow({ includeEmpty: true }, (row, r) => {
    const cells: Cell[] = []
    row.eachCell({ includeEmpty: true }, (cell, c) => {
      let v: unknown = cell.value
      if (v && typeof v === "object" && !(v instanceof Date)) {
        const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] }
        v = o.result !== undefined ? o.result : o.text !== undefined ? o.text : o.richText ? o.richText.map((t) => t.text).join("") : null
      }
      cells[c - 1] = v as Cell
    })
    rows[r - 1] = cells
  })
  return Array.from(rows, (r) => r ?? [])
}

export async function uploadFinancialsAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  if (!(await rateHit(s.db, "import_user", s.ctx.profile.userId))) return { ok: false, message: "Too many imports in the last hour. Try again later." }
  const borrowerId = await resolveBorrower(s, fd)
  if (!borrowerId) return { ok: false, message: "Choose the borrower these figures belong to." }
  const file = fd.get("file")
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose a file to upload." }
  if (file.size > 5 * 1024 * 1024) return { ok: false, message: "The file is larger than 5 MB. Upload the inputs sheet only." }
  let rows: Cell[][]
  try {
    rows = await readSheet(file)
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "The file couldn't be read." }
  }
  const parsed = parseInputSheet(rows)
  const errors = parsed.problems.filter((p) => p.severity === "error")
  if (errors.length) {
    return { ok: false, message: `Nothing was imported: ${errors.length} problem${errors.length === 1 ? "" : "s"} to fix in the file.`, details: errors.map((e) => `${e.where}: ${e.message}`) }
  }
  if (parsed.periods.length === 0) return { ok: false, message: "No periods found in the file." }
  const fileSha256 = createHash("sha256").update(Buffer.from(await file.arrayBuffer())).digest("hex")
  const res = await storeParsed(s, borrowerId, parsed.periods, "upload", `${file.name} (${parsed.units === "full" ? "full figures" : parsed.units}${parsed.conversion ? `; ${parsed.conversion.note}` : ""})`, fd.get("replace") === "on", new Map(), fileSha256)
  const warnings = parsed.problems.filter((p) => p.severity === "warning").map((w) => `${w.where}: ${w.message}`)
  if (res.ok) track("financials_imported", s.ctx.profile.userId, { periods: parsed.periods.length, source: "upload" })
  return { ...res, details: [...(res.details ?? []), ...warnings] }
}

export async function importFromCfoSuiteAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  if (!(await rateHit(s.db, "import_user", s.ctx.profile.userId))) return { ok: false, message: "Too many imports in the last hour. Try again later." }
  const borrowerId = await resolveBorrower(s, fd)
  if (!borrowerId) return { ok: false, message: "Choose the borrower." }
  const { data, error } = await s.db.rpc("cov_cfo_periods")
  if (error) return { ok: false, message: dbMessage(error) }
  const rows = (data ?? []) as Record<string, unknown>[]
  if (rows.length === 0) return { ok: false, message: "No CFO Suite periods found for this workspace." }
  // CFO Suite keeps figures in its books currency; Covenant Engine works in US dollars.
  const cur = await s.db.rpc("cov_cfo_books_currency")
  if (cur.error) return { ok: false, message: "CFO Suite's books currency couldn't be checked, so nothing was imported. Try again shortly." }
  const books = parseBooksCurrency(cur.data)
  if (!books.ok) return { ok: false, message: books.message }
  const converted = conversionIssue(books)
  const parsed: ParsedPeriod[] = []
  const skipped: string[] = []
  const extra = new Map<string, DataIssue[]>()
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))
  const abs = (v: unknown) => (num(v) === null ? null : Math.abs(num(v) as number))
  for (const r of rows) {
    const end = r.period_end ? toMonthEnd(String(r.period_end)) : null
    const months = Number(r.months_in_period)
    if (!end) {
      skipped.push(`${r.period_label}: no period end date`)
      continue
    }
    if (![1, 3, 6, 12].includes(months)) {
      skipped.push(`${r.period_label}: ${months}-month period`)
      continue
    }
    const issues: DataIssue[] = []
    if (r.has_cash_flow === false) {
      issues.push({ code: "cfo_no_cash_flow", severity: "warning", message: `CFO Suite has no cash flow statement for ${r.period_label}, so capex and principal repaid are not reliable.`, fix: "Upload the cash flow in CFO Suite, or enter capex and principal here." })
    }
    if (r.period_basis_confirmed === false) {
      issues.push({ code: "cfo_ytd_unconfirmed", severity: "warning", message: `CFO Suite hasn't confirmed whether ${r.period_label} is year to date or the period's own activity.`, fix: "Confirm the basis on CFO Suite's Data page, then import again." })
    }
    const diff = num(r.balance_sheet_difference)
    if (diff !== null && Math.abs(diff) >= 1) {
      issues.push({ code: "cfo_balance_sheet_difference", severity: "warning", message: `In CFO Suite, ${r.period_label}'s balance sheet doesn't balance (difference ${diff.toLocaleString("en-US")}).`, fix: "Fix the trial balance in CFO Suite, then import again." })
    }
    issues.push({ code: "cfo_tax_is_charge", severity: "info", field: "taxes_paid", message: "Taxes come from CFO Suite's income tax charge, not cash tax paid.", fix: "Replace with cash tax paid if a covenant uses it and the two differ." })
    if (converted) issues.push(converted)
    extra.set(`${end}|${months}`, issues)
    parsed.push({
      periodEnd: end,
      periodMonths: months as 1 | 3 | 6 | 12,
      isProjection: false,
      column: String(r.period_label),
      values: toUsd({
        revenue: num(r.revenue),
        ebitda: num(r.ebitda),
        interest_expense: abs(r.interest_expense),
        taxes_paid: num(r.tax),
        capex: r.has_cash_flow === false ? null : abs(r.capex),
        scheduled_principal: r.has_cash_flow === false ? null : abs(r.principal_repaid),
        cash: num(r.cash),
        total_debt: num(r.total_debt),
        current_assets: num(r.total_current_assets),
        current_liabilities: num(r.total_current_liabilities),
        total_equity: num(r.total_equity),
      }, books),
    })
  }
  if (parsed.length === 0) return { ok: false, message: "None of the CFO Suite periods could be used.", details: skipped }
  const detail = books.currency === "USD" ? "CFO Suite validated statements" : `CFO Suite validated statements, converted from ${books.currency} (${rateText(books)})`
  const res = await storeParsed(s, borrowerId, parsed, "cfo_suite", detail, fd.get("replace") === "on", extra)
  const notes = [
    ...(books.currency === "USD" || !res.ok ? [] : [`Converted from ${books.currency} to US dollars at ${rateText(books)}. The rate is noted on each period.`]),
    "Interest, capex and principal are taken as positive outflows. Principal is CFO Suite's actual repayment; replace it with scheduled principal if your agreement tests scheduled amounts.",
    ...skipped.map((x) => `Not imported: ${x}`),
  ]
  return { ...res, details: [...(res.details ?? []), ...notes] }
}

// ---------------------------------------------------------------------------
// Certificates
// ---------------------------------------------------------------------------

export async function prepareCertificateAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const facilityId = text(fd, "facility_id", 40)
  const testDate = date(fd, "test_date")
  if (!facilityId || !testDate) return { ok: false, message: "Choose the facility and the test date." }
  // What the certificate states beyond the calculations (COV-12).
  const atTestDate = amount(fd, "outstanding_at_test_date")
  if (atTestDate.error || (atTestDate.value !== null && atTestDate.value < 0)) return { ok: false, message: "Enter the amount outstanding at the test date as a positive number, or leave it blank." }
  const statement = { outstandingAtTestDate: atTestDate.value, defaultDisclosure: longText(fd, "default_disclosure", 2000) }
  const built = await buildCertificate(facilityId, testDate, undefined, statement)
  if (!built) return { ok: false, message: "That facility wasn't found." }
  if (built.snapshot.results.length === 0) return { ok: false, message: "This facility has no active covenants to certify." }
  if (!built.allAvailable) return { ok: false, message: "Some covenants can't be calculated for that date yet. Add the missing financial inputs first.", details: built.snapshot.results.filter((r) => r.status === "not_available" || r.status === "upcoming").map((r) => `${r.label}: ${r.notes[0] ?? "inputs missing"}`) }
  if (built.usedProjection) return { ok: false, message: "A certificate can only use actual figures. One or more inputs for that date are projections." }
  // The database sets every workflow field itself (COV-03).
  const { data, error } = await s.db.rpc("cov_certificate_prepare", {
    p_facility: facilityId,
    p_test_date: testDate,
    p_kind: "compliance",
    p_snapshot: built.snapshot,
    p_inputs_hash: built.fingerprint,
  })
  if (error) return { ok: false, message: error.code === "23505" ? "A certificate for this facility and date already exists. Open it, or withdraw it first." : dbMessage(error) }
  track("certificate_prepared", s.ctx.profile.userId, { covenants: built.snapshot.results.length })
  refresh()
  redirect(`/certificates/${String(data)}`)
}

export async function transitionCertificateAction(id: string, to: "reviewed" | "approved" | "withdrawn", note: string): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const { data: cert } = await s.db.from("cov_certificates").select("facility_id, test_date, snapshot, kind").eq("id", id).maybeSingle()
  if (!cert) return { ok: false, message: "That certificate wasn't found." }
  let hash: string | null = null
  let snapshot: unknown = null
  if (to === "approved" || to === "reviewed") {
    // The database checks this fingerprint at review and at approval, so a
    // certificate is never signed off on figures that changed after it was prepared.
    const built = await buildCertificate(String(cert.facility_id), String(cert.test_date), undefined, statementOf(cert.snapshot))
    if (!built) return { ok: false, message: "The facility behind this certificate no longer exists." }
    if (to === "approved" && built.data.ctx.app.requireInputReview && built.snapshot.openIssues > 0) {
      return { ok: false, message: `${built.snapshot.openIssues} input period${built.snapshot.openIssues === 1 ? " has" : "s have"} points nobody has reviewed. Review them on the Financial inputs page first.` }
    }
    // A compliance certificate rests on actual, calculable figures only; the
    // database checks this too (COV-R3-02).
    if (cert.kind === "compliance" && built.usedProjection) return { ok: false, message: "A certificate can only use actual figures. One or more inputs for that date are now projections. Withdraw it and prepare a new one when actual figures are in." }
    if (cert.kind === "compliance" && !built.allAvailable) return { ok: false, message: "Some covenants on this certificate can't be calculated from the current figures. Withdraw it and prepare a new one once the inputs are complete." }
    hash = built.fingerprint
    // The database also compares the stored results with this fresh
    // calculation, so a certificate written outside the app can't be signed off (COV-03).
    snapshot = built.snapshot
  }
  const { error } = await s.db.rpc("cov_certificate_transition", { p_id: id, p_to: to, p_note: note || null, p_inputs_hash: hash, p_snapshot: snapshot })
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: to === "approved" ? "Certificate approved." : to === "reviewed" ? "Marked as reviewed." : "Certificate withdrawn." }
}

export async function deleteDraftCertificateAction(id: string): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const { data: deleted, error } = await s.db.rpc("cov_certificate_delete_draft", { p_id: id })
  if (error) return { ok: false, message: dbMessage(error) }
  if (!deleted) return { ok: false, message: "Only a draft can be deleted. Withdraw a reviewed or approved certificate instead." }
  refresh()
  redirect("/certificates")
}

// ---------------------------------------------------------------------------
// Sample data
// ---------------------------------------------------------------------------

export async function loadSampleAction(): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const sample = buildSample(todayIso())
  const list = sample.borrowers[s.ctx.perspective]
  for (const b of list) {
    const { data: existing } = await s.db.from("cov_borrowers").select("id").eq("name", b.name).maybeSingle()
    if (existing) continue
    const { data: br, error: be } = await s.db.from("cov_borrowers").insert({ name: b.name, sector: b.sector, is_sample: true }).select("id").single()
    if (be || !br) return { ok: false, message: dbMessage(be) }
    const { data: fac, error: fe } = await s.db
      .from("cov_facilities")
      .insert({
        borrower_id: br.id, name: b.facility.name, lender: b.facility.lender, facility_type: b.facility.type,
        commitment: b.facility.commitment, outstanding: b.facility.outstanding, signed_date: b.facility.signed, maturity_date: b.facility.maturity, is_sample: true,
        notes: "Sample facility. Figures are illustrative.",
      })
      .select("id")
      .single()
    if (fe || !fac) return { ok: false, message: dbMessage(fe) }
    const covRows = b.covenants.map((c) => ({
      facility_id: fac.id, metric: c.metric, operator: c.operator, threshold: c.threshold, step_downs: c.stepDowns ?? [],
      frequency: "quarterly", first_test_date: sample.firstTestDate, equity_cure_allowed: Boolean(c.equityCure), max_cures: c.equityCure ? 2 : 0,
      clause_reference: c.clause, definition: `${METRICS[c.metric].formula}. Sample wording; replace with the facility agreement's definition.`,
    }))
    const { error: ce } = await s.db.from("cov_covenants").insert(covRows)
    if (ce) return { ok: false, message: dbMessage(ce) }
    const now = new Date().toISOString()
    const finRows = [
      ...b.quarters.map((v, i) => ({ v, end: sample.quarterEnds[i], proj: false, reviewed: i !== b.unreviewed })),
      ...b.projections.map((v, i) => ({ v, end: sample.projectionEnds[i], proj: true, reviewed: true })),
    ].map(({ v, end, proj, reviewed }) => {
      const values: Partial<Record<FinancialField, number | null>> = {}
      for (const f of FINANCIAL_FIELDS) values[f] = v[f] ?? null
      if (!reviewed) values.ebitda_addbacks = Math.round((values.ebitda ?? 0) * 0.32)
      return {
        borrower_id: br.id, period_end: end, period_months: 3, is_projection: proj, ...values, source: "sample", source_detail: "Sample data",
        reviewed_by: reviewed ? s.ctx.user.id : null, reviewed_at: reviewed ? now : null, review_note: reviewed ? "Sample data" : null,
      }
    })
    const { error: pe } = await s.db.from("cov_financials").insert(finRows)
    if (pe) return { ok: false, message: dbMessage(pe) }
  }
  refresh()
  return { ok: true, message: "Sample portfolio loaded. It's marked as sample data and can be removed in one click." }
}

export async function clearSampleAction(): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const { error } = await s.db.from("cov_borrowers").delete().eq("is_sample", true)
  if (error) return { ok: false, message: dbMessage(error) }
  await s.db.from("cov_facilities").delete().eq("is_sample", true)
  refresh()
  return { ok: true, message: "Sample data removed." }
}
