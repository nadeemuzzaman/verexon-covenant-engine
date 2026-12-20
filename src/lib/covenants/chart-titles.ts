/**
 * Action titles for the overview charts (design spec 13.1 item 1): the title
 * states what the chart shows, worked out from the same figures it draws.
 */

export type HeadroomPoint = { name: string; headroom: number }
export type ExposurePoint = { compliant: number; watch: number; breach: number; unknown: number }

const pct = (v: number) => `${Math.round(v * 100)}%`
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function headroomTitle(points: HeadroomPoint[], buffer: number): string {
  if (!points.length) return "Headroom at the latest test"
  const tightest = points.reduce((a, b) => (b.headroom < a.headroom ? b : a))
  const breached = points.filter((p) => p.headroom < 0).length
  const inside = points.filter((p) => p.headroom >= 0 && p.headroom < buffer).length
  if (breached) return `${plural(breached, "covenant is", "covenants are")} in breach; the tightest is ${tightest.name}`
  if (inside) return `${plural(inside, "covenant is", "covenants are")} inside the ${pct(buffer)} watch buffer; the tightest is ${tightest.name} at ${pct(tightest.headroom)}`
  return `Every covenant clears the ${pct(buffer)} watch buffer; the tightest is ${tightest.name} at ${pct(tightest.headroom)}`
}

export function exposureTitle(rows: ExposurePoint[], fmt: (v: number) => string): string {
  const sum = (k: keyof ExposurePoint) => rows.reduce((s, r) => s + r[k], 0)
  const total = sum("compliant") + sum("watch") + sum("breach") + sum("unknown")
  if (!total) return "Outstanding exposure by borrower"
  const atRisk = sum("watch") + sum("breach")
  if (!atRisk) return `All ${fmt(total)} outstanding sits with facilities that are compliant or awaiting data`
  return `${fmt(atRisk)} of ${fmt(total)} outstanding (${pct(atRisk / total)}) sits with facilities on watch or in breach`
}
