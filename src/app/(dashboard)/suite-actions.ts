"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { safePath } from "@/platform-kit/suite-home"
import { safeProductUrl } from "@/lib/suite"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Make another of the user's companies the active one. The choice is shared by
 * every Verexon product (merge stage 1); the database checks membership.
 * `next` (a path inside this product) is where to land; the overview otherwise.
 */
export async function switchCompanyAction(companyId: string, next?: string): Promise<{ error?: string }> {
  if (!UUID.test(companyId)) return { error: "That company can't be opened." }
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { error: "Please sign in again." }
  const { error } = await supabase.schema("platform").rpc("set_active_workspace", { p_id: companyId, p_app: "covenant_engine" })
  if (error) {
    console.error("[covenant-engine][suite] switch failed:", error.message)
    return { error: "That company can't be opened just now." }
  }
  revalidatePath("/", "layout")
  redirect((next && safePath(next)) || "/dashboard")
}

const APP_KEY = /^[a-z][a-z0-9_]{1,40}$/

/**
 * Open another Verexon product in the workspace that holds it (the switcher's
 * "via" link). The address comes from the user's own product list, never from
 * the browser, and the database checks that the user belongs to the workspace.
 */
export async function openProductAction(productKey: string, workspaceId: string): Promise<{ error?: string }> {
  if (!APP_KEY.test(productKey) || !UUID.test(workspaceId)) return { error: "That product can't be opened." }
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { error: "Please sign in again." }
  const [apps, workspaces] = await Promise.all([
    supabase.schema("platform").rpc("my_apps"),
    supabase.schema("platform").rpc("my_workspaces"),
  ])
  const app = Array.isArray(apps.data) ? (apps.data as { key?: unknown; base_url?: unknown }[]).find((a) => a.key === productKey) : undefined
  const url = app ? safeProductUrl(app.base_url) : null
  const holds =
    Array.isArray(workspaces.data) &&
    (workspaces.data as { id?: unknown; apps?: unknown }[]).some(
      (w) => w.id === workspaceId && Array.isArray(w.apps) && w.apps.includes(productKey),
    )
  if (!url || !holds) return { error: "That product can't be opened." }
  const { error } = await supabase.schema("platform").rpc("set_active_workspace", { p_id: workspaceId, p_app: productKey })
  if (error) {
    console.error("[covenant][suite] open product failed:", error.message)
    return { error: "That product can't be opened just now." }
  }
  redirect(url)
}
