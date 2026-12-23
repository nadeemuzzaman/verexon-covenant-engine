"use server"

import { toMonthEnd } from "@/lib/covenants/periods"

// Server actions for the Covenant release: agreement EBITDA definitions and
// itemised adjustments (F12), forecast scenarios and forward certificates
// (F13), and lender access and certificate submission (I08). Every write uses
// the signed-in user's own database session, so row level security and the
// security-definer functions in migration cov_0003 decide what is allowed.

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { buildCertificate } from "@/lib/certificates"
import { DRIVER_KEYS, readDrivers, validateDrivers, type Drivers } from "@/lib/covenants/forecast"
import { runForecast } from "@/lib/forecast-run"
import { NO_SESSION, amount, date, dbMessage, longText, session, text, type ActionResult } from "@/lib/actions-util"
import { ADJUSTMENT_CATEGORIES, type AdjustmentCategory } from "@/lib/covenants/types"
import { ADJUSTMENT_LABEL } from "@/lib/covenants/ebitda"
import { canManage } from "@/lib/workspace"

function refresh() {
  revalidatePath("/", "layout")
}

// ---------------------------------------------------------------------------
// F12: EBITDA definitions
// ---------------------------------------------------------------------------

export async function saveDefinitionAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const id = text(fd, "id", 40)
  const facilityId = text(fd, "facility_id", 40)
  if (!facilityId) return { ok: false, message: "Missing facility." }
  const name = text(fd, "name", 120)
  if (!name) return { ok: false, message: "Name the definition as the agreement does, for example Consolidated EBITDA." }

  const capPct = amount(fd, "cap_pct")
  if (capPct.error || (capPct.value !== null && (capPct.value <= 0 || capPct.value >= 100))) return { ok: false, message: "The overall add-back cap must be a percentage above 0 and below 100, or blank for no cap." }
  const capAmount = amount(fd, "cap_amount")
  if (capAmount.error || (capAmount.value !== null && capAmount.value < 0)) return { ok: false, message: "The overall add-back cap in dollars can't be negative." }
  const capBasis = fd.get("cap_basis") === "adjusted" ? "adjusted" : "reported"
  const netting = amount(fd, "cash_netting_cap")
  if (netting.error || (netting.value !== null && netting.value < 0)) return { ok: false, message: "The cash netting cap can't be negative." }

  // COV-42: EBITDA the agreement fixes for quarters before closing, one per line:
  // "2025-03-31, 30" or "2025-03-31, 30, Schedule 9".
  const deemedLines = longText(fd, "deemed_ebitda", 2000)?.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) ?? []
  if (deemedLines.length > 8) return { ok: false, message: "Enter at most eight quarters of deemed EBITDA." }
  const deemed: { period_end: string; amount: number; reference: string | null }[] = []
  for (const [i, line] of deemedLines.entries()) {
    const m = line.match(/^(\d{4}-\d{2}-\d{2})\s*[,;]\s*\$?(-?[\d,]+(?:\.\d+)?)\s*(?:[,;]\s*(.{1,120}))?$/)
    if (!m) return { ok: false, message: `Deemed EBITDA line ${i + 1} should read like "2025-03-31, 30" or "2025-03-31, 30, Schedule 9".` }
    const end = toMonthEnd(m[1])
    if (end !== m[1] || ![3, 6, 9, 12].includes(Number(end.slice(5, 7)))) return { ok: false, message: `Deemed EBITDA line ${i + 1}: use a quarter-end date (31 March, 30 June, 30 September or 31 December).` }
    if (deemed.some((d) => d.period_end === end)) return { ok: false, message: `Deemed EBITDA: the quarter to ${end} is entered twice.` }
    deemed.push({ period_end: end, amount: Number(m[2].replace(/,/g, "")), reference: m[3]?.trim() || null })
  }
  deemed.sort((a, b) => a.period_end.localeCompare(b.period_end))

  const rules: Record<string, { allowed: boolean; cap_pct: number | null; cap_amount: number | null; in_overall_cap?: false }> = {}
  for (const c of ADJUSTMENT_CATEGORIES) {
    // Items the definition itself sets have no rules (COV-41).
    if (c === "definitional") continue
    const mode = String(fd.get(`rule_${c}`) ?? "allowed")
    const pct = amount(fd, `cap_pct_${c}`)
    const amt = amount(fd, `cap_amount_${c}`)
    if (pct.error || (pct.value !== null && (pct.value <= 0 || pct.value >= 100))) return { ok: false, message: `${ADJUSTMENT_LABEL[c]}: the cap must be a percentage above 0 and below 100.` }
    if (amt.error || (amt.value !== null && amt.value < 0)) return { ok: false, message: `${ADJUSTMENT_LABEL[c]}: the cap in dollars can't be negative.` }
    // COV-09: whether the category sits inside the overall add-back cap.
    const outside = fd.get(`in_cap_${c}`) === "off"
    if (mode === "not_allowed") rules[c] = { allowed: false, cap_pct: null, cap_amount: null }
    else if (pct.value !== null || amt.value !== null || outside) rules[c] = { allowed: true, cap_pct: pct.value, cap_amount: amt.value, ...(outside ? { in_overall_cap: false as const } : {}) }
  }

  const row = {
    facility_id: facilityId,
    name,
    clause_reference: text(fd, "clause_reference", 120),
    definition_text: longText(fd, "definition_text", 4000),
    cap_pct: capPct.value,
    cap_basis: capBasis,
    cap_amount: capAmount.value,
    category_rules: rules,
    cash_netting_cap: netting.value,
    deemed_ebitda: deemed,
  }
  const { error } = id ? await s.db.from("cov_definitions").update(row).eq("id", id) : await s.db.from("cov_definitions").insert(row)
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: id ? "Definition updated. Every covenant that uses it has been retested." : `${name} saved. Choose it on each covenant that uses it.` }
}

export async function deleteDefinitionAction(id: string): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const { error } = await s.db.from("cov_definitions").delete().eq("id", id)
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: "Definition deleted. Covenants that used it now use the starting-point calculation." }
}

// ---------------------------------------------------------------------------
// F12: itemised adjustments
// ---------------------------------------------------------------------------

export async function saveAdjustmentAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const financialId = text(fd, "financial_id", 40)
  if (!financialId) return { ok: false, message: "Choose the period." }
  const category = String(fd.get("category") ?? "") as AdjustmentCategory
  if (!(ADJUSTMENT_CATEGORIES as readonly string[]).includes(category)) return { ok: false, message: "Choose the kind of adjustment." }
  const amt = amount(fd, "amount")
  if (amt.error) return { ok: false, message: `Amount: ${amt.error}.` }
  if (amt.value === null || amt.value === 0) return { ok: false, message: "Enter the amount. Use a negative amount for a deduction, such as a one-off gain." }
  const description = text(fd, "description", 300)
  if (!description) return { ok: false, message: "Describe the adjustment so a reviewer can trace it." }
  // COV-28: a period flow, or a figure stated as at this period end.
  const basis = fd.get("basis") === "test_date" ? "test_date" : "period"
  const { error } = await s.db.from("cov_adjustments").insert({
    financial_id: financialId,
    category,
    amount: amt.value,
    description,
    evidence: text(fd, "evidence", 300),
    ...(basis === "test_date" ? { basis } : {}),
  })
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: "Adjustment recorded. Tests using this period have been recalculated." }
}

export async function deleteAdjustmentAction(id: string): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const { error } = await s.db.from("cov_adjustments").delete().eq("id", id)
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: "Adjustment removed." }
}

// ---------------------------------------------------------------------------
// I08: lender access (borrower side)
// ---------------------------------------------------------------------------

export async function inviteLenderAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  if (!canManage(s.ctx)) return { ok: false, message: "Only the workspace owner can invite a lender." }
  const facilityId = text(fd, "facility_id", 40)
  const email = (text(fd, "lender_email", 254) ?? "").toLowerCase()
  if (!facilityId) return { ok: false, message: "Missing facility." }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, message: "Enter the lender contact's work email." }
  if (email === s.ctx.profile.email.toLowerCase()) return { ok: false, message: "Enter the lender's email, not your own." }
  const { error } = await s.db.from("cov_lender_access").insert({
    facility_id: facilityId,
    lender_email: email,
    note: longText(fd, "note", 500),
    invited_by: s.ctx.user.id,
  })
  if (error) return { ok: false, message: error.code === "23505" ? "That person already has access or an open invitation to this facility." : dbMessage(error) }
  refresh()
  return {
    ok: true,
    message: `Invitation recorded for ${email}.`,
    details: ["Ask them to sign in (or create a free login) with this email and open Shared with me. They can then accept access."],
  }
}

export async function revokeLenderAccessAction(id: string): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const { error } = await s.db.rpc("cov_lender_access_revoke", { p_id: id })
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: "Access ended. The lender can no longer see this facility." }
}

export async function submitCertificateAction(id: string): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const { error } = await s.db.rpc("cov_certificate_submit", { p_id: id })
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: "Sent to the lender. They can now accept it or return it with a reason." }
}

export async function postCertificateMessageAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const id = text(fd, "certificate_id", 40)
  const body = longText(fd, "body", 2000)
  if (!id || !body) return { ok: false, message: "Write a message first." }
  const { error } = await s.db.rpc("cov_certificate_message", { p_id: id, p_body: body })
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: "Message added to the certificate's record." }
}

// ---------------------------------------------------------------------------
// I08: lender side
// ---------------------------------------------------------------------------

export async function respondToInvitationAction(id: string, accept: boolean): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const { error } = await s.db.rpc("cov_lender_respond", { p_id: id, p_accept: accept })
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: accept ? "Access accepted. The facility now appears under Shared with me." : "Invitation declined." }
}

export async function lenderDecideAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const id = text(fd, "certificate_id", 40)
  const decision = String(fd.get("decision") ?? "")
  if (!id || !["accepted", "returned"].includes(decision)) return { ok: false, message: "Choose accept or return." }
  const { error } = await s.db.rpc("cov_lender_decide", { p_id: id, p_decision: decision, p_note: longText(fd, "note", 2000) ?? "" })
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  return { ok: true, message: decision === "accepted" ? "Certificate accepted. The borrower sees your acceptance." : "Certificate returned to the borrower with your reason." }
}

// ---------------------------------------------------------------------------
// F13: forecast scenarios, forward certificates, projected periods
// ---------------------------------------------------------------------------

function forecastUrl(borrowerId: string, facilityId: string | null, scenario: string) {
  const q = new URLSearchParams({ borrower: borrowerId, scenario })
  if (facilityId) q.set("facility", facilityId)
  return `/forecast?${q.toString()}`
}

export async function saveScenarioAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const borrowerId = text(fd, "borrower_id", 40)
  const facilityId = text(fd, "facility_id", 40)
  const name = text(fd, "name", 80)
  if (!borrowerId) return { ok: false, message: "Choose the borrower." }
  if (!name) return { ok: false, message: "Name the scenario, for example Lender downside." }
  const raw: Record<string, number> = {}
  for (const k of DRIVER_KEYS) {
    const a = amount(fd, k)
    if (a.error || a.value === null) return { ok: false, message: "Enter every driver as a number." }
    raw[k] = a.value
  }
  const drivers = readDrivers(raw, raw as unknown as Drivers)
  const problems = validateDrivers(drivers)
  if (problems.length) return { ok: false, message: "Check the drivers.", details: problems }
  const { data, error } = await s.db.from("cov_scenarios").insert({ borrower_id: borrowerId, name, drivers }).select("id").single()
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  redirect(forecastUrl(borrowerId, facilityId, String(data.id)))
}

export async function deleteScenarioAction(id: string, borrowerId: string, facilityId: string | null): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const { error } = await s.db.from("cov_scenarios").delete().eq("id", id)
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  redirect(forecastUrl(borrowerId, facilityId, "base"))
}

export async function prepareForwardCertificateAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const borrowerId = text(fd, "borrower_id", 40)
  const facilityId = text(fd, "facility_id", 40)
  const scenario = text(fd, "scenario", 40) ?? "base"
  const testDate = date(fd, "test_date")
  if (!borrowerId || !facilityId || !testDate) return { ok: false, message: "Choose the facility and the forecast test date." }
  const run = await runForecast(borrowerId, scenario)
  if ("error" in run) return { ok: false, message: run.error }
  const built = await buildCertificate(facilityId, testDate, {
    periods: run.periods,
    scenario: run.scenarioName,
    drivers: run.drivers as unknown as Record<string, number>,
    note: run.scenarioNote,
  })
  if (!built) return { ok: false, message: "That facility wasn't found." }
  if (built.snapshot.results.length === 0) return { ok: false, message: "This facility has no active covenants." }
  if (!built.allAvailable) return { ok: false, message: "Some covenants can't be calculated on that date from the forecast.", details: built.snapshot.results.filter((r) => r.value === null && !r.notes.some((n) => n.startsWith("No "))).map((r) => `${r.label}: ${r.notes[0] ?? "inputs missing"}`) }
  // One live forward certificate per facility and date: the database replaces
  // the earlier draft and sets every workflow field itself (COV-03).
  const { data, error } = await s.db.rpc("cov_certificate_prepare", {
    p_facility: facilityId,
    p_test_date: testDate,
    p_kind: "forecast",
    p_snapshot: built.snapshot,
    p_inputs_hash: built.fingerprint,
  })
  if (error) return { ok: false, message: dbMessage(error) }
  refresh()
  redirect(`/certificates/${String(data)}`)
}

export async function applyForecastAction(_prev: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  const s = await session()
  if (!s) return NO_SESSION
  const borrowerId = text(fd, "borrower_id", 40)
  const scenario = text(fd, "scenario", 40) ?? "base"
  if (!borrowerId) return { ok: false, message: "Choose the borrower." }
  const run = await runForecast(borrowerId, scenario)
  if ("error" in run) return { ok: false, message: run.error }
  const { data: existing, error: readErr } = await s.db.from("cov_financials").select("id, period_end, period_months, source").eq("borrower_id", borrowerId).gt("period_end", run.base.lastActual)
  if (readErr) return { ok: false, message: dbMessage(readErr) }
  const rows = existing ?? []
  const keep = new Set(run.forecast.map((p) => p.periodEnd))
  // Earlier forecast rows that this run doesn't cover are removed; projections entered by hand are never touched.
  const stale = rows.filter((r) => r.source === "forecast" && !keep.has(String(r.period_end))).map((r) => String(r.id))
  if (stale.length) {
    const { error } = await s.db.from("cov_financials").delete().in("id", stale)
    if (error) return { ok: false, message: dbMessage(error) }
  }
  const skipped: string[] = []
  let written = 0
  for (const p of run.forecast) {
    const clash = rows.find((r) => String(r.period_end) === p.periodEnd)
    if (clash && clash.source !== "forecast") {
      skipped.push(p.periodEnd)
      continue
    }
    const row = {
      borrower_id: borrowerId,
      period_end: p.periodEnd,
      period_months: 3,
      is_projection: true,
      source: "forecast",
      source_detail: `Scenario: ${run.scenarioName}`.slice(0, 200),
      ...p.values,
    }
    const res = clash
      ? await s.db.from("cov_financials").update(row).eq("id", String(clash.id))
      : await s.db.from("cov_financials").insert(row)
    if (res.error) return { ok: false, message: dbMessage(res.error) }
    written++
  }
  refresh()
  return {
    ok: true,
    message: `${written} projected quarter${written === 1 ? "" : "s"} saved from ${run.scenarioName}. The test calendar and overview now show these projections.`,
    details: skipped.length ? [`Kept your own projections for ${skipped.join(", ")}; the forecast did not overwrite them.`] : undefined,
  }
}
