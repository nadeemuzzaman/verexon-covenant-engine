// The signed-in user's profile, workspace and settings, from one database call
// (cov_context, migration cov_0001). The database checks who is calling; this
// app holds no service-role key, so a page can only ever see its own
// workspace's rows.

import { cache } from "react"
import { buildSuiteNav, EMPTY_SUITE, otherWorkspacesWithApp, type SuiteNav } from "@/lib/suite"
import { decideEntitlement, entitlementLookup } from "@/lib/entitlement"
import type { User } from "@supabase/supabase-js"
import { createSupabaseServerClient, getCurrentUser, type CovDb } from "@/lib/supabase/auth"

export type ProfileStatus = "pending" | "active" | "suspended"
export type Perspective = "borrower" | "lender"
export type DisplayUnitsSetting = "auto" | "full" | "thousands" | "millions"

export type WorkspaceContext = {
  user: User
  profile: {
    userId: string
    email: string
    fullName: string | null
    status: ProfileStatus
    isPlatformAdmin: boolean
  }
  clientId: string
  clientName: string
  role: "owner" | "admin" | "member"
  displayUnits: DisplayUnitsSetting
  fiscalYearEndMonth: number
  perspective: Perspective
  watchBufferPct: number | null
  signatoryName: string | null
  signatoryTitle: string | null
  platform: { productName: string; supportEmail: string; requireApproval: boolean }
  app: { defaultWatchBufferPct: number; requireInputReview: boolean; certificateDisclaimer: string }
  /** False when the user's plan doesn't include Covenant Engine (shared platform entitlements). */
  entitled: boolean
  /** True when the plan couldn't be read and PLATFORM_ENTITLEMENT_MODE=closed keeps the user out (audit PLAT-05). */
  planUnknown: boolean
  /** Links to the user's other Verexon products and companies (merge stage 1). */
  suite: SuiteNav
  /** Other workspaces of the user's that hold Covenant Engine (for the not-in-plan page). */
  holdingElsewhere: { id: string; name: string }[]
}

export const DEFAULT_PLATFORM = { productName: "Verexon", supportEmail: "nadeem@verexonconsultancy.com", requireApproval: false }
export const DEFAULT_APP = {
  defaultWatchBufferPct: 15,
  requireInputReview: true,
  certificateDisclaimer:
    "Prepared from figures supplied by management. Calculations follow the covenant definitions recorded in this workspace, which may differ from the facility agreement. This certificate is not legal, accounting or tax advice and should be checked against the facility agreement before it is delivered.",
}

type Raw = Record<string, unknown>
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null)
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null)

export function parseContext(user: User, raw: Raw | null): WorkspaceContext | null {
  if (!raw || !raw.client_id) return null
  const platform = (raw.platform ?? {}) as Raw
  const app = (raw.app ?? {}) as Raw
  return {
    entitled: true,
    planUnknown: false,
    suite: EMPTY_SUITE,
    holdingElsewhere: [],
    user,
    profile: {
      userId: String(raw.user_id),
      email: String(raw.email ?? user.email ?? ""),
      fullName: str(raw.full_name),
      status: (raw.status as ProfileStatus) ?? "pending",
      isPlatformAdmin: Boolean(raw.is_platform_admin),
    },
    clientId: String(raw.client_id),
    clientName: str(raw.client_name) ?? "My company",
    role: (raw.role as WorkspaceContext["role"]) ?? "member",
    displayUnits: (["auto", "full", "thousands", "millions"].includes(String(raw.display_units)) ? raw.display_units : "auto") as DisplayUnitsSetting,
    fiscalYearEndMonth: Number(raw.fiscal_year_end_month) || 12,
    perspective: raw.perspective === "lender" ? "lender" : "borrower",
    watchBufferPct: numOrNull(raw.watch_buffer_pct),
    signatoryName: str(raw.signatory_name),
    signatoryTitle: str(raw.signatory_title),
    platform: {
      productName: str(platform.product_name) ?? DEFAULT_PLATFORM.productName,
      supportEmail: str(platform.support_email) ?? DEFAULT_PLATFORM.supportEmail,
      requireApproval: Boolean(platform.require_approval),
    },
    app: {
      defaultWatchBufferPct: numOrNull(app.default_watch_buffer_pct) ?? DEFAULT_APP.defaultWatchBufferPct,
      requireInputReview: app.require_input_review === undefined ? true : Boolean(app.require_input_review),
      certificateDisclaimer: str(app.certificate_disclaimer) ?? DEFAULT_APP.certificateDisclaimer,
    },
  }
}

/** The signed-in user's context, or null. Cached for one request. */
export const getWorkspaceContext = cache(async (): Promise<WorkspaceContext | null> => {
  const user = await getCurrentUser()
  if (!user) return null
  const supabase = await createSupabaseServerClient()
  if (!supabase) return null
  const { data, error } = await supabase.rpc("cov_context")
  if (error) {
    console.error("[covenant-engine][workspace] context failed:", error.message)
    return null
  }
  const ctx = parseContext(user, data as Raw | null)
  if (!ctx) return null
  const platform = await loadPlatform(supabase)
  const plan = decideEntitlement(entitlementLookup(platform.workspaces, ctx.clientId, APP_KEY))
  if (plan.answer.kind === "unknown") {
    console.warn(
      `[covenant-engine][workspace] plan could not be confirmed; ${plan.answer.letIn ? "letting the user in (entitlement mode open)" : "holding at the status page (entitlement mode closed)"}`,
    )
  }
  return {
    ...ctx,
    entitled: plan.entitled,
    planUnknown: plan.planUnknown,
    suite: buildSuiteNav(platform.apps, platform.workspaces, APP_KEY, "company"),
    holdingElsewhere: otherWorkspacesWithApp(platform.workspaces, APP_KEY),
  }
})

/**
 * The user's products and companies from the shared platform layer. A failed
 * lookup returns null for that part: the plan answer is then "unknown" (open
 * mode lets the user in, closed mode shows the status page) and the switcher hides.
 */
async function loadPlatform(supabase: CovDb): Promise<{ apps: unknown; workspaces: unknown }> {
  const run = async (fn: "my_apps" | "my_workspaces") => {
    try {
      const { data, error } = await supabase.schema("platform").rpc(fn)
      if (error) {
        console.error(`[covenant-engine][workspace] ${fn} failed:`, error.message)
        return null
      }
      return data as unknown
    } catch (e) {
      console.error(`[covenant-engine][workspace] ${fn} failed:`, e instanceof Error ? e.message : e)
      return null
    }
  }
  const [apps, workspaces] = await Promise.all([run("my_apps"), run("my_workspaces")])
  return { apps, workspaces }
}

/** Kept for callers and tests: whether a my_apps answer lists the product. */
export function plansInclude(rows: unknown, app: string): boolean {
  if (!Array.isArray(rows)) return true
  return rows.some((r) => (r as { key?: unknown })?.key === app)
}

export const APP_KEY = "covenant_engine"

/** Context for an active workspace, or null (pending, paused or signed out). */
export async function getActiveContext(): Promise<WorkspaceContext | null> {
  const ctx = await getWorkspaceContext()
  return ctx && ctx.profile.status === "active" && ctx.entitled ? ctx : null
}

export function effectiveWatchBuffer(ctx: WorkspaceContext): number {
  return ctx.watchBufferPct ?? ctx.app.defaultWatchBufferPct
}

export const APP_NAME = "Covenant Engine"

/** "Verexon Covenant Engine", from the platform's umbrella name. */
export function productTitle(ctx: Pick<WorkspaceContext, "platform"> | null): string {
  return `${ctx?.platform.productName ?? DEFAULT_PLATFORM.productName} ${APP_NAME}`
}

export const canManage = (ctx: WorkspaceContext) => ctx.role === "owner" || ctx.role === "admin"
