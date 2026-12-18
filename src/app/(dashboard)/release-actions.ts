"use server"

// Server actions for the Covenant release: agreement EBITDA definitions and
// itemised adjustments (F12), forecast scenarios and forward certificates
// (F13), and lender access and certificate submission (I08). Every write uses
// the signed-in user's own database session, so row level security and the
// security-definer functions in migration cov_0003 decide what is allowed.

import { revalidatePath } from "next/cache"
import { NO_SESSION, amount, dbMessage, longText, session, text, type ActionResult } from "@/lib/actions-util"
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

  const rules: Record<string, { allowed: boolean; cap_pct: number | null; cap_amount: number | null }> = {}
  for (const c of ADJUSTMENT_CATEGORIES) {
    const mode = String(fd.get(`rule_${c}`) ?? "allowed")
    const pct = amount(fd, `cap_pct_${c}`)
    const amt = amount(fd, `cap_amount_${c}`)
    if (pct.error || (pct.value !== null && (pct.value <= 0 || pct.value >= 100))) return { ok: false, message: `${ADJUSTMENT_LABEL[c]}: the cap must be a percentage above 0 and below 100.` }
    if (amt.error || (amt.value !== null && amt.value < 0)) return { ok: false, message: `${ADJUSTMENT_LABEL[c]}: the cap in dollars can't be negative.` }
    if (mode === "not_allowed") rules[c] = { allowed: false, cap_pct: null, cap_amount: null }
    else if (pct.value !== null || amt.value !== null) rules[c] = { allowed: true, cap_pct: pct.value, cap_amount: amt.value }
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
  return { ok: true, message: "Definition deleted. Covenants that used it now use the standard calculation." }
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
  const { error } = await s.db.from("cov_adjustments").insert({
    financial_id: financialId,
    category,
    amount: amt.value,
    description,
    evidence: text(fd, "evidence", 300),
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
