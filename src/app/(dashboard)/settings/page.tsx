import type { Metadata } from "next"
import { getDisplayCurrency } from "@/lib/display-currency"
import { redirect } from "next/navigation"
import { SettingsClient, type WorkspaceStatus } from "@/components/settings/settings-client"
import { requireUser } from "@/lib/supabase/auth"
import { canManage, getActiveContext, productTitle } from "@/lib/workspace"
import { getWorkspaceData } from "@/lib/data"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { isMissingFunction } from "@/lib/pe-consent"

export const metadata: Metadata = { title: "Settings" }

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser()
  const [{ tab }, ctx, data, display] = await Promise.all([searchParams, getActiveContext(), getWorkspaceData(), getDisplayCurrency()])
  if (!ctx) redirect("/pending")
  // Investor access shows only once the platform's investor-link functions exist.
  const db = await createSupabaseServerClient()
  const pe = db ? await db.rpc("cov_pe_links") : null
  const investorAccess = pe && !pe.error ? { count: Array.isArray(pe.data) ? pe.data.length : 0 } : pe && !isMissingFunction(pe.error) ? { count: 0 } : null

  const status: WorkspaceStatus[] = [
    {
      label: "Database",
      ok: Boolean(data?.connected && !data.loadError),
      detail: data?.loadError
        ? `Covenant tables couldn't be read: ${data.loadError}`
        : `Connected. ${data?.facilities.length ?? 0} facilit${data?.facilities.length === 1 ? "y" : "ies"}, ${data?.covenants.length ?? 0} covenants and ${data?.periods.length ?? 0} input periods stored.`,
    },
    {
      label: "Data isolation",
      ok: true,
      detail: `Private workspace for ${ctx.clientName}. The database itself limits every query to this workspace; the app holds no key that could read other clients.`,
    },
    {
      label: "Shared with CFO Suite",
      ok: true,
      detail: "One login and one workspace across Verexon products. Financial statements in CFO Suite can be imported on the Financial inputs page.",
    },
    {
      label: "Input review before approval",
      ok: ctx.app.requireInputReview,
      detail: ctx.app.requireInputReview
        ? "On. A certificate can only be approved once flagged inputs behind it are reviewed."
        : "Off. Certificates can be approved with unreviewed inputs.",
    },
    {
      label: "AI drafting",
      ok: false,
      detail: "Not used. Every figure and status in Covenant Engine comes from the calculation rules shown on the Definitions page.",
    },
  ]

  return (
    <SettingsClient
      investorAccess={investorAccess}
      initialTab={tab ?? "account"}
      productTitle={productTitle(ctx)}
      account={{
        email: user.email ?? "",
        fullName: ctx.profile.fullName ?? "",
        lastSignIn: user.last_sign_in_at ?? null,
        createdAt: user.created_at ?? null,
        role: ctx.role,
      }}
      workspace={{
        company: ctx.clientName,
        canEdit: canManage(ctx),
        units: ctx.displayUnits,
        displayCurrency: display.unavailable ?? display.currency,
        displayFactor: display.factor,
        fiscalYearEndMonth: ctx.fiscalYearEndMonth,
        perspective: ctx.perspective,
        watchBufferPct: ctx.watchBufferPct,
        signatoryName: ctx.signatoryName,
        signatoryTitle: ctx.signatoryTitle,
      }}
      appDefaults={ctx.app}
      platform={ctx.profile.isPlatformAdmin ? ctx.platform : null}
      isPlatformAdmin={ctx.profile.isPlatformAdmin}
      status={status}
    />
  )
}
