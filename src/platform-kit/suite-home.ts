/**
 * Verexon platform kit: suite home (merge stage 3).
 * Canonical copy: verexon-cfo-suite/platform-kit/. Each product carries an identical
 * copy in src/platform-kit/, checked by MANIFEST.json. Do not edit a copy by hand:
 * change the canonical file and run platform-kit/sync.sh.
 *
 * Pure helpers over platform.suite_status() rows, so they can be tested without a
 * database. Each product keeps its own name and address; the suite home only links.
 */

export type Tone = "ok" | "watch" | "act"
export type SuiteKey = "founder" | "investor" | "assurance"

export interface SuiteFigure {
  label: string
  value: string
  tone: Tone
}

export interface SuiteCard {
  appKey: string
  appName: string
  workspaceId: string
  workspaceName: string
  /** Address of the product, swapped to its Vercel address when the user is on a Vercel host. */
  href: string
  current: boolean
  /** null when the product has not published a summary for this workspace yet. */
  headline: string | null
  figures: SuiteFigure[]
  tone: Tone | null
  updatedAt: string | null
}

export interface SuiteAttention {
  appName: string
  workspaceName: string
  label: string
  tone: Tone
  href: string
  updatedAt: string | null
}

export interface SuiteHome {
  suite: SuiteKey
  label: string
  cards: SuiteCard[]
  attention: SuiteAttention[]
}

export const SUITE_LABELS: Record<SuiteKey, string> = {
  founder: "Founder suite",
  investor: "Investor suite",
  assurance: "Assurance suite",
}

type Row = Record<string, unknown>
const rows = (v: unknown): Row[] => (Array.isArray(v) ? (v.filter((r) => r && typeof r === "object") as Row[]) : [])
const text = (v: unknown): string => (typeof v === "string" ? v : "")
const tone = (v: unknown): Tone | null => (v === "ok" || v === "watch" || v === "act" ? v : null)

export function isSuiteKey(v: unknown): v is SuiteKey {
  return v === "founder" || v === "investor" || v === "assurance"
}

/** Only https origins on a Verexon or Vercel host, so a bad row can't send a user elsewhere. */
export function safeOrigin(raw: unknown): string | null {
  try {
    const u = new URL(text(raw))
    if (u.protocol !== "https:") return null
    if (!/(^|\.)verexonconsultancy\.com$/.test(u.hostname) && !/\.vercel\.app$/.test(u.hostname)) return null
    return u.origin
  } catch {
    return null
  }
}

/** Same rule as the database: one leading slash, no scheme, no //, no backslash, no "..". */
export function safePath(raw: unknown): string | null {
  const p = text(raw) || "/"
  if (!/^\/[A-Za-z0-9/_?=&.%-]{0,199}$/.test(p)) return null
  if (p.startsWith("//") || p.includes("..")) return null
  return p
}

/** The product's address for this visitor: its Vercel address on a Vercel host, when it has one. */
export function productOrigin(row: Row, host: string): string | null {
  const base = safeOrigin(row.base_url)
  if (!base) return null
  const onVercel = /\.vercel\.app$/i.test(host.split(":")[0] ?? "")
  const fallback = safeOrigin(row.fallback_url)
  return onVercel && fallback ? fallback : base
}

const TONE_RANK: Record<Tone, number> = { act: 0, watch: 1, ok: 2 }

/**
 * Build the suite home for one suite. Returns null when the user holds fewer than
 * two products in it (a single-product user never sees a suite home).
 */
export function buildSuiteHome(
  statusRows: unknown,
  suite: SuiteKey,
  appKey: string,
  host: string,
  /** The workspaces the user is working in now. When given, only that workspace's card of this product is "current". */
  activeWorkspaceIds?: string[],
): SuiteHome | null {
  const cards: SuiteCard[] = []
  const attention: SuiteAttention[] = []
  for (const r of rows(statusRows)) {
    const key = text(r.app_key)
    const workspaceId = text(r.workspace_id)
    const origin = productOrigin(r, host)
    if (!key || !workspaceId || !origin) continue
    const appName = text(r.app_name) || key
    const workspaceName = text(r.workspace_name) || "Unnamed"
    const headline = text(r.headline) || null
    const updatedAt = text(r.computed_at) || null
    const figures: SuiteFigure[] = rows(r.figures)
      .map((f) => ({ label: text(f.label), value: text(f.value), tone: tone(f.tone) ?? "ok" }))
      .filter((f) => f.label && f.value)
      .slice(0, 4)
    cards.push({
      appKey: key,
      appName,
      workspaceId,
      workspaceName,
      href: origin + "/",
      current: key === appKey && (!activeWorkspaceIds || activeWorkspaceIds.includes(workspaceId)),
      headline,
      figures: headline ? figures : [],
      tone: headline ? tone(r.tone) : null,
      updatedAt: headline ? updatedAt : null,
    })
    if (!headline) continue
    for (const a of rows(r.attention).slice(0, 5)) {
      const t = tone(a.tone)
      const path = safePath(a.path)
      const label = text(a.label)
      if (!t || t === "ok" || !path || !label) continue
      attention.push({ appName, workspaceName, label, tone: t, href: origin + path, updatedAt })
    }
  }
  const products = new Set(cards.map((c) => c.appKey))
  if (products.size < 2 || !products.has(appKey)) return null
  attention.sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone] || (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))
  return { suite, label: SUITE_LABELS[suite], cards, attention: attention.slice(0, 10) }
}

/** Plain words for how long ago a summary was computed. */
export function updatedLabel(iso: string | null, now: Date = new Date()): string {
  if (!iso) return ""
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ""
  const mins = Math.max(0, Math.round((now.getTime() - t) / 60000))
  if (mins < 1) return "Updated just now"
  if (mins < 60) return `Updated ${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `Updated ${hours} h ago`
  const days = Math.round(hours / 24)
  return `Updated ${days} day${days === 1 ? "" : "s"} ago`
}
