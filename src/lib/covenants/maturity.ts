/**
 * Lender maturity wall (feature I11): outstanding exposure by the year each
 * facility matures, with the share that falls due within two years.
 */

export type MaturityFacility = { outstanding: number | null; maturityDate: string | null; status: "active" | "repaid" | "in_default" }
export type MaturityBucket = { year: string; outstanding: number; facilities: number }
export type MaturityWall = { buckets: MaturityBucket[]; total: number; dueWithin24m: number; undated: number }

export function maturityWall(facilities: MaturityFacility[], today: string): MaturityWall {
  const live = facilities.filter((f) => f.status !== "repaid" && (f.outstanding ?? 0) > 0)
  const byYear = new Map<string, MaturityBucket>()
  let undated = 0
  let dueWithin24m = 0
  const cutoff = new Date(`${today}T00:00:00Z`)
  cutoff.setUTCMonth(cutoff.getUTCMonth() + 24)
  const cutoffIso = cutoff.toISOString().slice(0, 10)
  for (const f of live) {
    const amt = f.outstanding as number
    if (!f.maturityDate) {
      undated += amt
      continue
    }
    const year = f.maturityDate.slice(0, 4)
    const b = byYear.get(year) ?? { year, outstanding: 0, facilities: 0 }
    b.outstanding += amt
    b.facilities += 1
    byYear.set(year, b)
    if (f.maturityDate <= cutoffIso) dueWithin24m += amt
  }
  const buckets = [...byYear.values()].sort((a, b) => a.year.localeCompare(b.year))
  const total = live.reduce((s, f) => s + (f.outstanding as number), 0)
  return { buckets, total, dueWithin24m, undated }
}

export function maturityTitle(w: MaturityWall, fmt: (v: number) => string): string {
  if (!w.total) return "Outstanding by maturity year"
  const pct = Math.round((w.dueWithin24m / w.total) * 100)
  if (!w.dueWithin24m) {
    const first = w.buckets[0]
    return first ? `Nothing matures in the next 24 months; the first maturity is ${first.year} with ${fmt(first.outstanding)}` : "No facility has a maturity date yet"
  }
  return `${fmt(w.dueWithin24m)} of ${fmt(w.total)} outstanding (${pct}%) matures within 24 months`
}
