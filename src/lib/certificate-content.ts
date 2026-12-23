// Pure comparison of certificate snapshots, safe on server and client.

/** JSON with object keys sorted, so two snapshots compare by content (jsonb reorders keys). */
function canonical(v: unknown): string {
  const norm = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(norm)
    if (x && typeof x === "object") {
      return Object.fromEntries(Object.keys(x as Record<string, unknown>).sort().map((k) => [k, norm((x as Record<string, unknown>)[k])]))
    }
    return x
  }
  return JSON.stringify(norm(JSON.parse(JSON.stringify(v ?? null))))
}

/**
 * True when a stored certificate shows exactly what a fresh calculation gives:
 * the same results, periods, facility and test date. The database makes the
 * same comparison at review and approval (cov_0018, COV-03).
 */
export function sameCertifiedContent(stored: unknown, fresh: unknown): boolean {
  const pick = (s: unknown) => {
    const o = (s ?? {}) as Record<string, unknown>
    return { results: o.results ?? null, periods: o.periods ?? null, facility: o.facility ?? null, testDate: o.testDate ?? null }
  }
  return canonical(pick(stored)) === canonical(pick(fresh))
}
