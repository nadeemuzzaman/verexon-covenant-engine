"use server"

import { revalidatePath } from "next/cache"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { getActiveContext } from "@/lib/workspace"
import { dbMessage } from "@/lib/actions-util"

export type AdminActionResult = { ok: boolean; message: string }

/** Approve, pause or restore a client account. The database checks the caller is a platform admin. */
export async function setUserStatusAction(userId: string, status: string): Promise<AdminActionResult> {
  const ctx = await getActiveContext()
  const db = await createSupabaseServerClient()
  if (!ctx?.profile.isPlatformAdmin || !db) return { ok: false, message: "Only a Verexon platform admin can do this." }
  const { data, error } = await db.rpc("cov_admin_set_status", { p_user: userId, p_status: status })
  if (error) return { ok: false, message: dbMessage(error) }
  revalidatePath("/admin")
  const verb = status === "active" ? "now has access" : status === "suspended" ? "is paused" : "is waiting for approval"
  return { ok: true, message: `${data} ${verb}.` }
}

/** Whether new sign-ups wait for approval before they can use any Verexon product. */
export async function setRequireApprovalAction(requireApproval: boolean): Promise<AdminActionResult> {
  const ctx = await getActiveContext()
  const db = await createSupabaseServerClient()
  if (!ctx?.profile.isPlatformAdmin || !db) return { ok: false, message: "Only a Verexon platform admin can do this." }
  const { error } = await db.rpc("cov_update_platform", {
    p_product_name: ctx.platform.productName,
    p_support_email: ctx.platform.supportEmail,
    p_require_approval: requireApproval,
  })
  if (error) return { ok: false, message: dbMessage(error) }
  revalidatePath("/admin")
  return {
    ok: true,
    message: requireApproval ? "New sign-ups will now wait for your approval." : "New sign-ups now get access as soon as they confirm their email.",
  }
}
