/**
 * Investor suite: what the consented company figures (platform_0013,
 * linked_company_status_for) add to a fund's own summary. Pure, so PE Command
 * Center can test it without a database. Counts only; company names stay in PE.
 */

import type { Tone } from "./suite-home"

export interface LinkedStatusRow {
  company_id: string
  app_key: string
  tone: string
  computed_at: string
}

export interface PortfolioWatch {
  /** Companies whose worst linked status is "act" (breach, runway under six months). */
  act: number
  /** Companies whose worst linked status is "watch". */
  watch: number
  /** Companies whose newest linked figures are older than the stale limit. */
  stale: number
  /** Companies with at least one linked product. */
  linked: number
  attention: { label: string; tone: Tone; path: string }[]
}

/** Linked figures older than this are called out as not recently updated. */
export const STALE_DAYS = 45

const rank = (t: string): number => (t === "act" ? 2 : t === "watch" ? 1 : 0)

export function portfolioWatch(rows: readonly LinkedStatusRow[], now: Date = new Date(), path = "/portfolio"): PortfolioWatch {
  const byCompany = new Map<string, { worst: number; newest: number }>()
  for (const r of rows) {
    const t = Date.parse(r.computed_at)
    const cur = byCompany.get(r.company_id) ?? { worst: 0, newest: Number.NEGATIVE_INFINITY }
    cur.worst = Math.max(cur.worst, rank(r.tone))
    if (Number.isFinite(t)) cur.newest = Math.max(cur.newest, t)
    byCompany.set(r.company_id, cur)
  }
  let act = 0, watch = 0, stale = 0
  const limit = now.getTime() - STALE_DAYS * 24 * 60 * 60 * 1000
  for (const c of byCompany.values()) {
    if (c.worst === 2) act += 1
    else if (c.worst === 1) watch += 1
    if (c.newest < limit) stale += 1
  }
  const plural = (n: number) => (n === 1 ? "1 portfolio company" : `${n} portfolio companies`)
  const attention: PortfolioWatch["attention"] = []
  if (act) attention.push({ label: `${plural(act)} ${act === 1 ? "needs" : "need"} action on runway or covenants`, tone: "act", path })
  if (watch) attention.push({ label: `${plural(watch)} ${watch === 1 ? "is" : "are"} on watch for runway or covenants`, tone: "watch", path })
  if (stale) attention.push({ label: `${plural(stale)}: shared figures not updated in ${STALE_DAYS} days`, tone: "watch", path })
  return { act, watch, stale, linked: byCompany.size, attention }
}
