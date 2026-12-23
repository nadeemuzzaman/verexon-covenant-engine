"use server"

import { getDisplayCurrency } from "@/lib/display-currency"
import { isCurrency } from "@/lib/currencies"

import { revalidatePath } from "next/cache"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { getActiveContext } from "@/lib/workspace"
import type { DisplayUnits } from "@/lib/format-prefs"
import { dbMessage } from "@/lib/actions-util"

export type SettingsFormState = { error?: string; success?: string } | undefined

const UNITS: DisplayUnits[] = ["auto", "full", "thousands", "millions"]

function text(v: FormDataEntryValue | null, max = 120): string {
  return String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max)
}

async function db() {
  const ctx = await getActiveContext()
  const supabase = await createSupabaseServerClient()
  if (!ctx || !supabase) return null
  return { ctx, supabase }
}

function done(message: string): SettingsFormState {
  revalidatePath("/", "layout")
  return { success: message }
}

/** Your own name. */
export async function updateProfileAction(_prev: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  const c = await db()
  if (!c) return { error: "Your workspace isn't available right now." }
  const fullName = text(formData.get("fullName"))
  if (!fullName) return { error: "Enter your name." }
  const { error } = await c.supabase.rpc("cov_update_profile", { p_full_name: fullName })
  if (error) return { error: dbMessage(error) }
  return done("Saved.")
}

/** Client layer: company name, display units, fiscal year end and Covenant Engine preferences. Owner or admin. */
export async function updateWorkspaceSettingsAction(_prev: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  const c = await db()
  if (!c) return { error: "Your workspace isn't available right now." }
  if (c.ctx.role !== "owner" && c.ctx.role !== "admin") return { error: "Only the workspace owner can change these settings." }
  const company = text(formData.get("company"))
  const units = String(formData.get("units") ?? "") as DisplayUnits
  const fyEnd = Number(formData.get("fiscalYearEndMonth"))
  const perspective = String(formData.get("perspective") ?? "borrower")
  const bufferRaw = String(formData.get("watchBufferPct") ?? "").trim()
  const buffer = bufferRaw ? Number(bufferRaw) : null
  if (!company) return { error: "Enter the company name." }
  if (!UNITS.includes(units)) return { error: "Choose how figures are shown." }
  if (!Number.isInteger(fyEnd) || fyEnd < 1 || fyEnd > 12) return { error: "Choose the month your fiscal year ends." }
  if (perspective !== "borrower" && perspective !== "lender") return { error: "Choose the perspective." }
  if (buffer !== null && (!Number.isFinite(buffer) || buffer < 1 || buffer > 50)) return { error: "The watch buffer must be between 1% and 50%, or blank." }
  const { error } = await c.supabase.rpc("cov_update_workspace", {
    p_company: company,
    p_display_units: units,
    p_fiscal_year_end_month: fyEnd,
    p_perspective: perspective,
    p_watch_buffer_pct: buffer,
    p_signatory_name: text(formData.get("signatoryName")),
    p_signatory_title: text(formData.get("signatoryTitle")),
  })
  if (error) return { error: dbMessage(error) }
  const currency = String(formData.get("displayCurrency") ?? "")
  if (currency && currency !== (await getDisplayCurrency()).currency) {
    if (!isCurrency(currency)) return { error: "Choose a currency from the list." }
    const res = await c.supabase.rpc("cov_set_display_currency", { p_currency: currency })
    if (res.error) return { error: dbMessage(res.error) }
  }
  return done("Workspace settings saved. Every page and test now uses them.")
}

/** App layer: Covenant Engine defaults. Platform admins only (checked again in the database). */
export async function updateAppSettingsAction(_prev: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  const c = await db()
  if (!c || !c.ctx.profile.isPlatformAdmin) return { error: "Only a Verexon platform admin can change app settings." }
  const buffer = Number(formData.get("defaultWatchBufferPct"))
  if (!Number.isFinite(buffer) || buffer < 1 || buffer > 50) return { error: "The default watch buffer must be between 1% and 50%." }
  const disclaimer = String(formData.get("certificateDisclaimer") ?? "").trim()
  if (!disclaimer) return { error: "Enter the certificate disclaimer." }
  const { error } = await c.supabase.rpc("cov_update_app_settings", {
    p_watch_buffer_pct: buffer,
    p_require_input_review: formData.get("requireInputReview") === "on",
    p_disclaimer: disclaimer,
  })
  if (error) return { error: dbMessage(error) }
  return done("Covenant Engine defaults saved.")
}

/** Platform layer: brand, support contact and sign-up approval for every Verexon product. */
export async function updatePlatformSettingsAction(_prev: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  const c = await db()
  if (!c || !c.ctx.profile.isPlatformAdmin) return { error: "Only a Verexon platform admin can change platform settings." }
  const { error } = await c.supabase.rpc("cov_update_platform", {
    p_product_name: text(formData.get("productName"), 40),
    p_support_email: String(formData.get("supportEmail") ?? "").trim().toLowerCase(),
    p_require_approval: formData.get("requireApproval") === "on",
  })
  if (error) return { error: dbMessage(error) }
  return done("Platform settings saved. Every Verexon product now uses them.")
}
