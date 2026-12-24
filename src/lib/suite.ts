/**
 * Verexon suite navigation (merge stage 1). Pure helpers over the shared
 * platform layer's answers, so they can be tested without a database.
 * Each product keeps its own name and address; this only links between them.
 */

import { productOriginOf } from "@/platform-kit/hosts"

export interface SuiteProduct {
  key: string
  name: string
  url: string
  current: boolean
  /** founder, investor or both (platform.apps.suite). */
  suite: string
  /**
   * Set when none of the user's active workspaces holds this product: opening it
   * first makes this workspace active, so the product doesn't say "not part of
   * your plan" (rehearsal finding, 23 Dec). Shown beside the product's name.
   */
  via?: { id: string; name: string }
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

/** Only the products' own addresses (kit hosts.ts), so a bad row can't send a user elsewhere. */
export function safeProductUrl(raw: unknown): string | null {
  return productOriginOf(raw)
}

/**
 * The workspace to open a product in, when no active workspace holds it: the
 * first one by name that does. Null when an active workspace already holds it
 * (no switch needed) or when none of the user's workspaces does.
 */
export function workspaceToOpen(workspaces: unknown, productKey: string): { id: string; name: string } | null {
  const holding = rows(workspaces).filter(
    (r) => text(r.id) && Array.isArray(r.apps) && (r.apps as unknown[]).includes(productKey),
  )
  if (holding.length === 0 || holding.some((r) => r.is_active === true)) return null
  const first = holding[0]
  return { id: text(first.id), name: text(first.name) || "Unnamed" }
}

/**
 * The user's other workspaces that hold this product, by name: what the "not part of
 * your plan" page offers when the active company doesn't have it (rehearsal finding).
 */
export function otherWorkspacesWithApp(workspaces: unknown, appKey: string): { id: string; name: string }[] {
  return rows(workspaces)
    .filter((r) => text(r.id) && r.is_active !== true && Array.isArray(r.apps) && (r.apps as unknown[]).includes(appKey))
    .map((r) => ({ id: text(r.id), name: text(r.name) || "Unnamed" }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function buildSuiteNav(apps: unknown, workspaces: unknown, appKey: string, kind: "company" | "firm"): SuiteNav {
  const products: SuiteProduct[] = []
  for (const r of rows(apps)) {
    const url = safeProductUrl(r.base_url)
    const key = text(r.key)
    if (!key || !url) continue
    const via = key === appKey ? null : workspaceToOpen(workspaces, key)
    products.push({ key, name: text(r.name) || key, url, current: key === appKey, suite: text(r.suite), ...(via ? { via } : {}) })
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
