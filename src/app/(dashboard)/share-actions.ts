"use server"

import { track } from "@/lib/observability/track"

import { revalidatePath } from "next/cache"
import { NO_SESSION, dbMessage, session, text } from "@/lib/actions-util"
import { canManage } from "@/lib/workspace"
import { SHARE_DAYS, hashShareToken, newShareToken } from "@/lib/share-token"
import { rateHit } from "@/lib/rate-limit"

export type ShareResult = { ok: boolean; message: string; path?: string }

export async function createShareLinkAction(_prev: ShareResult | undefined, fd: FormData): Promise<ShareResult> {
  const s = await session()
  if (!s) return NO_SESSION
  if (!canManage(s.ctx)) return { ok: false, message: "Only the workspace owner or an admin can share a certificate." }
  const certificateId = text(fd, "certificate_id", 40)
  if (!certificateId) return { ok: false, message: "Choose the certificate." }
  const days = Number(fd.get("days"))
  if (!(SHARE_DAYS as readonly number[]).includes(days)) return { ok: false, message: "Choose how long the link works." }
  if (!(await rateHit(s.db, "share_create_user", s.ctx.profile.userId))) return { ok: false, message: "Too many links created in the last hour. Try again later." }
  const token = newShareToken()
  const { error } = await s.db.from("cov_certificate_shares").insert({
    certificate_id: certificateId,
    token_hash: hashShareToken(token),
    label: text(fd, "label", 120),
    expires_at: new Date(Date.now() + days * 86_400_000).toISOString(),
  })
  if (error) {
    return { ok: false, message: error.code === "42501" ? "Only an approved compliance certificate can be shared." : dbMessage(error) }
  }
  revalidatePath(`/certificates/${certificateId}`)
  track("share_link_created", s.ctx.profile.userId, { days })
  return { ok: true, message: `Link created. It works for ${days} days. Copy it now: it is shown only once.`, path: `/share/${token}` }
}

export async function revokeShareLinkAction(id: string): Promise<ShareResult> {
  const s = await session()
  if (!s) return NO_SESSION
  if (!canManage(s.ctx)) return { ok: false, message: "Only the workspace owner or an admin can revoke a link." }
  const { data, error } = await s.db.from("cov_certificate_shares").update({ revoked_at: new Date().toISOString() }).eq("id", id).is("revoked_at", null).select("certificate_id")
  if (error) return { ok: false, message: dbMessage(error) }
  if (!data?.length) return { ok: false, message: "That link was already revoked or isn't yours to change." }
  revalidatePath(`/certificates/${String(data[0].certificate_id)}`)
  return { ok: true, message: "Link revoked. It stops working at once." }
}
