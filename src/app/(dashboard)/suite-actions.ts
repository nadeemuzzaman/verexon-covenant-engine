"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { createSupabaseServerClient } from "@/lib/supabase/auth"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Make another of the user's companies the active one. The choice is shared by
 * every Verexon product (merge stage 1); the database checks membership.
 */
export async function switchCompanyAction(companyId: string): Promise<{ error?: string }> {
  if (!UUID.test(companyId)) return { error: "That company can't be opened." }
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { error: "Please sign in again." }
  const { error } = await supabase.schema("platform").rpc("set_active_workspace", { p_id: companyId, p_app: "covenant_engine" })
  if (error) {
    console.error("[covenant-engine][suite] switch failed:", error.message)
    return { error: "That company can't be opened just now." }
  }
  revalidatePath("/", "layout")
  redirect("/dashboard")
}
