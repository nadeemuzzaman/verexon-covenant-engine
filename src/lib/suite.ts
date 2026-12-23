/**
 * Verexon suite navigation (merge stage 1). Pure helpers over the shared
 * platform layer's answers, so they can be tested without a database.
 * Each product keeps its own name and address; this only links between them.
 */

export interface SuiteProduct {
  key: string
  name: string
  url: string
  current: boolean
  /** founder, investor or both (platform.apps.suite). */
  suite: string
}

export interface SuiteGroup {
  key: "founder" | "investor"
  label: string
  products: SuiteProduct[]
}

export interface SuiteCompany {
  id: string
  name: string
  active: boolean
}

export interface SuiteNav {
  /** Products on the user's plan, current one included. Empty when the user has only this one. */
  products: SuiteProduct[]
  /** The same products under their suite headings (merge stage 2). Empty when products is empty. */
  groups: SuiteGroup[]
  /** Companies the user can switch between in this product. Empty when there is only one. */
  companies: SuiteCompany[]
}

export const EMPTY_SUITE: SuiteNav = { products: [], groups: [], companies: [] }

type Row = Record<string, unknown>
const rows = (v: unknown): Row[] => (Array.isArray(v) ? (v.filter((r) => r && typeof r === "object") as Row[]) : [])
const text = (v: unknown): string => (typeof v === "string" ? v : "")

/** Only https addresses on a Verexon or Vercel host are linked, so a bad row can't send a user elsewhere. */
export function safeProductUrl(raw: unknown): string | null {
  try {
    const u = new URL(text(raw))
    if (u.protocol !== "https:") return null
    if (!/(^|\.)verexonconsultancy\.com$/.test(u.hostname) && !/\.vercel\.app$/.test(u.hostname)) return null
    return u.origin
  } catch {
    return null
  }
}

export function buildSuiteNav(apps: unknown, workspaces: unknown, appKey: string, kind: "company" | "firm"): SuiteNav {
  const products: SuiteProduct[] = []
  for (const r of rows(apps)) {
    const url = safeProductUrl(r.base_url)
    const key = text(r.key)
    if (!key || !url) continue
    products.push({ key, name: text(r.name) || key, url, current: key === appKey, suite: text(r.suite) })
  }
  const companies: SuiteCompany[] = rows(workspaces)
    .filter((r) => r.kind === kind && Array.isArray(r.apps) && (r.apps as unknown[]).includes(appKey))
    .map((r) => ({ id: text(r.id), name: text(r.name) || "Unnamed", active: r.is_active === true }))
    .filter((c) => c.id)
  const shown = products.length > 1 && products.some((p) => p.current) ? products : []
  return { products: shown, groups: groupBySuite(shown), companies: companies.length > 1 ? companies : [] }
}

const SUITES: { key: SuiteGroup["key"]; label: string }[] = [
  { key: "founder", label: "Founder suite" },
  { key: "investor", label: "Investor suite" },
]

/**
 * Put products under the Founder and Investor suites. A product for both
 * (Covenant Engine) goes under the suite the user's other products are in,
 * under both when they have both kinds, and under Founder when it is alone.
 * Products with an unknown suite go under Founder so nothing is hidden.
 */
export function groupBySuite(products: SuiteProduct[]): SuiteGroup[] {
  if (products.length === 0) return []
  const kind = (p: SuiteProduct) => (p.suite === "investor" ? "investor" : p.suite === "both" ? "both" : "founder")
  const hasFounder = products.some((p) => kind(p) === "founder")
  const hasInvestor = products.some((p) => kind(p) === "investor")
  const groups: SuiteGroup[] = []
  for (const s of SUITES) {
    const list = products.filter((p) => {
      const k = kind(p)
      if (k === s.key) return true
      if (k !== "both") return false
      return s.key === "founder" ? hasFounder || !hasInvestor : hasInvestor
    })
    if (list.length > 0) groups.push({ ...s, products: list })
  }
  return groups
}

/**
 * Whether the company the user is working in has this product. Uses the
 * company's own row when the platform layer lists it; otherwise falls back to
 * any of the user's companies. Anything but a list fails open.
 */
export function workspaceHasApp(workspaces: unknown, workspaceId: string, appKey: string): boolean {
  if (!Array.isArray(workspaces)) return true
  const list = rows(workspaces)
  const own = list.find((r) => text(r.id) === workspaceId)
  if (own) return Array.isArray(own.apps) && (own.apps as unknown[]).includes(appKey)
  return list.some((r) => Array.isArray(r.apps) && (r.apps as unknown[]).includes(appKey))
}
