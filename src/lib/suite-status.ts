// Covenant Engine's summary for the Verexon suite home (merge stage 3).
// Shapes the figures the overview already computes into the platform kit's
// StatusInput, and publishes it with the signed-in user's session. Headline
// numbers only: no lender, borrower or facility names leave this product, so
// facilities are referred to by their position ("Facility 2").

import { publishStatus, type StatusInput } from "@/platform-kit/status"
import { isSuiteKey, safePath, type SuiteHome, type SuiteKey } from "@/platform-kit/suite-home"
import { FIRST_STEPS, suiteOnboarding, type OnboardingStep } from "@/platform-kit/onboarding"
import type { SuiteGroup } from "@/lib/suite"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { covenantTitle, fmtDate, fmtPct } from "@/lib/covenants/format"
import type { TestStatus } from "@/lib/covenants/types"
import type { WorkspaceData } from "@/lib/data"
import { APP_KEY } from "@/lib/workspace"

/**
 * Which suite /suite shows: the ?s= value when valid, otherwise the suite the
 * switcher lists Covenant Engine under (founder when the user has founder
 * products or only this one, investor when their other products are investor ones).
 */
export function pickSuite(raw: unknown, groups: SuiteGroup[]): SuiteKey {
  const v = Array.isArray(raw) ? raw[0] : raw
  // Only a suite the switcher actually shows for this user; anything else falls back.
  if (isSuiteKey(v) && groups.some((g) => g.key === v)) return v
  return groups.find((g) => g.products.some((p) => p.current))?.key ?? "founder"
}

/** Where a "Get started" row on the suite home goes, or null once the step is done. */
export type OnboardingLink =
  | { kind: "here"; path: string }
  | { kind: "switch"; workspaceId: string; path: string }
  | { kind: "away"; href: string }

export interface OnboardingRow extends OnboardingStep {
  key: string
  link: OnboardingLink | null
}

/**
 * The suite home's "Get started" list, or null when every product is set up.
 * A step in Covenant Engine opens in-app for the active company; for another of
 * the user's companies it switches company first (the kit's link would open the
 * step in the wrong company). Other products link to their own address.
 */
export function onboardingRows(home: SuiteHome): { rows: OnboardingRow[]; done: number; total: number } | null {
  const ob = suiteOnboarding(home)
  if (!ob) return null
  // The kit makes one step per card that has a first step, in card order.
  const cards = home.cards.filter((c) => FIRST_STEPS[c.appKey] && safePath(FIRST_STEPS[c.appKey].path))
  const rows = ob.steps.map((step, i): OnboardingRow => {
    const card = cards[i]
    const matched = card && card.appKey === step.appKey && card.workspaceName === step.workspaceName ? card : null
    const key = `${step.appKey}-${matched?.workspaceId ?? i}`
    if (step.done) return { ...step, key, link: null }
    if (step.appKey === APP_KEY && matched) {
      const path = new URL(step.href).pathname
      return { ...step, key, link: matched.current ? { kind: "here", path } : { kind: "switch", workspaceId: matched.workspaceId, path } }
    }
    return { ...step, key, link: { kind: "away", href: step.href } }
  })
  return { rows, done: ob.done, total: ob.total }
}

/** Headroom below this share of the threshold puts a covenant on the suite home's watch list. */
export const SUITE_WATCH_HEADROOM = 0.1

export interface CovenantStatusSource {
  /** Every facility in the workspace, in the order the product lists them. */
  facilityIds: string[]
  /** Latest result of each active covenant that has one. */
  results: { facilityId: string; label: string; status: TestStatus; headroomPct: number | null }[]
  /** Next test date across active covenants (ISO), or null. */
  nextTest: string | null
  certificatesAwaitingApproval: number
  sample: boolean
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The suite-home status for one company, or null when it has no facilities yet. */
export function covenantStatusInput(src: CovenantStatusSource): StatusInput | null {
  if (src.facilityIds.length === 0) return null
  const position = new Map(src.facilityIds.map((id, i) => [id, i + 1]))
  const where = (facilityId: string) => (position.has(facilityId) ? `Facility ${position.get(facilityId)}` : "Facility")
  const byHeadroom = (a: { headroomPct: number | null }, b: { headroomPct: number | null }) => (a.headroomPct ?? 0) - (b.headroomPct ?? 0)

  const breaches = src.results.filter((r) => r.status === "breach").sort(byHeadroom)
  const tight = src.results
    .filter((r) => r.status !== "breach" && r.headroomPct !== null && r.headroomPct < SUITE_WATCH_HEADROOM)
    .sort(byHeadroom)
  const known = src.results.filter((r) => r.headroomPct !== null)
  const lowest = known.length ? Math.min(...known.map((r) => r.headroomPct as number)) : null
  const missing = src.results.filter((r) => r.status === "not_available").length
  const certs = Math.max(0, Math.floor(src.certificatesAwaitingApproval))

  let headline: string
  if (breaches.length) headline = `${plural(breaches.length, "covenant", "covenants")} in breach`
  else if (lowest !== null && lowest < SUITE_WATCH_HEADROOM) headline = `Lowest headroom ${fmtPct(lowest)}`
  else if (known.length === 0 && src.results.every((r) => r.status === "not_available")) headline = "No covenant result yet"
  else if (missing) headline = "All tested covenants within limits"
  else headline = "All covenants within limits"
  if (src.sample) headline += " (sample data)"

  const tone = breaches.length ? "act" : tight.length || certs ? "watch" : "ok"

  const covenantItems = [
    ...breaches.map((r) => ({ label: `${where(r.facilityId)}: ${r.label} in breach`, tone: "act" as const, path: `/facilities/${r.facilityId}` })),
    ...tight.map((r) => ({ label: `${where(r.facilityId)}: ${r.label} headroom ${fmtPct(r.headroomPct)}`, tone: "watch" as const, path: `/facilities/${r.facilityId}` })),
  ]
  const attention = [
    ...covenantItems.slice(0, certs ? 4 : 5),
    ...(certs ? [{ label: `${plural(certs, "certificate", "certificates")} awaiting approval`, tone: "watch" as const, path: "/certificates" }] : []),
  ]

  return {
    headline,
    tone,
    figures: [
      { label: "Facilities", value: String(src.facilityIds.length), tone: "ok" },
      { label: "Covenants in breach", value: String(breaches.length), tone: breaches.length ? "act" : "ok" },
      {
        label: "Lowest headroom",
        value: lowest === null ? "Not tested" : fmtPct(lowest),
        tone: lowest === null ? "ok" : lowest < 0 ? "act" : lowest < SUITE_WATCH_HEADROOM ? "watch" : "ok",
      },
      { label: "Next test date", value: src.nextTest ? fmtDate(src.nextTest) : "None", tone: "ok" },
    ],
    attention,
  }
}

/** The overview's figures for this company, as covenantStatusInput expects them. */
export function statusSourceFromData(data: WorkspaceData, certificatesAwaitingApproval: number): CovenantStatusSource {
  const active = data.views.filter((v) => v.covenant.active && v.facility.status !== "repaid")
  return {
    facilityIds: data.facilities.map((f) => f.id),
    results: active
      .filter((v) => v.current)
      .map((v) => ({ facilityId: v.facility.id, label: covenantTitle(v.covenant), status: v.current!.status, headroomPct: v.current!.headroomPct })),
    nextTest: active.map((v) => v.next.date).filter(Boolean).sort()[0] ?? null,
    certificatesAwaitingApproval,
    sample: data.hasSample,
  }
}

/**
 * Publish this company's summary to the suite home. Never throws and never
 * blocks the page: a missing platform function (platform_0010 not applied) or
 * any error is logged and ignored.
 */
export async function publishCovenantStatus(data: WorkspaceData): Promise<void> {
  try {
    if (data.loadError || data.facilities.length === 0) return
    const db = await createSupabaseServerClient()
    if (!db) return
    // Prepared, reviewed, then approved: a reviewed certificate waits for the owner's approval.
    const { count, error } = await db.from("cov_certificates").select("id", { count: "exact", head: true }).eq("status", "reviewed")
    if (error) console.error("[covenant-engine][suite status] certificate count failed:", error.message)
    const input = covenantStatusInput(statusSourceFromData(data, count ?? 0))
    if (!input) return
    await publishStatus(
      (payload) => db.schema("platform").rpc("publish_status", { p_workspace: data.ctx.clientId, p_app: APP_KEY, ...payload }),
      input,
      "covenant-engine",
    )
  } catch (e) {
    console.error("[covenant-engine][suite status] not published:", e instanceof Error ? e.message : e)
  }
}
