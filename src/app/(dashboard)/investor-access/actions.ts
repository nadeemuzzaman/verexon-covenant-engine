"use server"

// Company side of PE Command Center links: check a code, accept it, or
// withdraw an accepted link. The database functions check owner or admin
// themselves; these actions check it first only to give a clear message.

import { revalidatePath } from "next/cache"
import { NO_SESSION, session, type ActionResult } from "@/lib/actions-util"
import { canManage } from "@/lib/workspace"
import { rateHit } from "@/lib/rate-limit"
import { hashPeCode, isMissingFunction, normalisePeCode } from "@/lib/pe-consent"

export type CodePreview =
  | { ok: true; code: string; investorName: string; companyName: string; expiresAt: string }
  | { ok: false; message: string }

const NOT_READY = "Investor links need a one-time database update that isn't applied yet. Nothing was shared."
const BAD_CODE = "That code isn't valid. It may be mistyped, already used, withdrawn or past its 14 days. Ask the investor for a new one."
const SHAPE = "Codes look like PE-XXXX-XXXX-XXXX-XXXX. Check it and try again."
const MANAGER = "Only an owner or admin of this company can share its certificates with an investor."

async function guard() {
  const s = await session()
  if (!s) return { error: NO_SESSION.message } as const
  if (!canManage(s.ctx)) return { error: MANAGER } as const
  return s
}

export async function previewPeCodeAction(input: string): Promise<CodePreview> {
  const s = await guard()
  if ("error" in s) return { ok: false, message: s.error ?? NO_SESSION.message }
  const code = normalisePeCode(String(input ?? ""))
  if (!code) return { ok: false, message: SHAPE }
  if (!(await rateHit(s.db, "pe_code_user", s.ctx.profile.userId))) return { ok: false, message: "Too many codes checked in the last hour. Try again later." }
  const { data, error } = await s.db.rpc("cov_pe_link_preview", { p_code_hash: hashPeCode(code) })
  if (error) return { ok: false, message: isMissingFunction(error) ? NOT_READY : error.code === "42501" ? MANAGER : "The code couldn't be checked just now. Try again shortly." }
  const row = (Array.isArray(data) ? data[0] : null) as { product: string; investor_name: string | null; company_name: string; code_expires_at: string } | null
  if (!row) return { ok: false, message: BAD_CODE }
  if (row.product !== "covenant") return { ok: false, message: "This code is for CFO Suite, not Covenant Engine. Enter it in CFO Suite under Investor access instead." }
  return { ok: true, code, investorName: row.investor_name ?? "The investor", companyName: row.company_name, expiresAt: row.code_expires_at }
}

export async function acceptPeCodeAction(input: string): Promise<ActionResult> {
  const s = await guard()
  if ("error" in s) return { ok: false, message: s.error ?? NO_SESSION.message }
  const code = normalisePeCode(String(input ?? ""))
  if (!code) return { ok: false, message: SHAPE }
  const { error } = await s.db.rpc("cov_pe_link_accept", { p_code_hash: hashPeCode(code) })
  if (error) {
    if (isMissingFunction(error)) return { ok: false, message: NOT_READY }
    if (error.code === "42501" || /not allowed/i.test(error.message)) return { ok: false, message: MANAGER }
    if (/another product/i.test(error.message)) return { ok: false, message: "This code is for CFO Suite, not Covenant Engine." }
    return { ok: false, message: BAD_CODE }
  }
  revalidatePath("/investor-access")
  return { ok: true, message: `Shared. The investor can now see ${s.ctx.clientName}'s approved compliance certificates, read-only. You can withdraw this at any time below.` }
}

export async function revokePeLinkAction(linkId: string): Promise<ActionResult> {
  const s = await guard()
  if ("error" in s) return { ok: false, message: s.error ?? NO_SESSION.message }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(linkId ?? ""))) return { ok: false, message: "Unknown link." }
  const { error } = await s.db.rpc("cov_pe_link_revoke", { p_link: linkId })
  if (error) {
    if (isMissingFunction(error)) return { ok: false, message: NOT_READY }
    if (error.code === "42501") return { ok: false, message: "Only an owner or admin of this company can withdraw investor access." }
    return { ok: false, message: "That link wasn't found or is already withdrawn." }
  }
  revalidatePath("/investor-access")
  return { ok: true, message: "Withdrawn. The investor no longer sees this company's certificates." }
}
