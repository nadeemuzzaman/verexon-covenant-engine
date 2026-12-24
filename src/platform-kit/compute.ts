/**
 * Server-side compute (anti-cloning, audit CFO-06; product-principles.md).
 * Proprietary engines run only on the server: the browser sends inputs to a
 * server action or route, and receives results shaped for display. Engine
 * modules start with `import "server-only"`, so a build fails if a client
 * component imports one; leakedStrings() is the second check, run against the
 * built browser chunks. Pure helpers: each product passes its own rate limiter.
 */

export type ComputeResult<T> = { ok: true; value: T } | { ok: false; error: string }

export interface ComputeLimits {
  /** Largest JSON size of the input, in bytes. */
  maxBytes: number
  /** Largest number of rows when the input is an array or has a `rows`/`grid` array. */
  maxRows?: number
}

export const DEFAULT_LIMITS: ComputeLimits = { maxBytes: 512_000, maxRows: 5_000 }

/** Checks size before any work; returns a plain message for the user, or null when fine. */
export function inputProblem(input: unknown, limits: ComputeLimits = DEFAULT_LIMITS): string | null {
  let json: string
  try {
    json = JSON.stringify(input) ?? ""
  } catch {
    return "The input could not be read."
  }
  if (new TextEncoder().encode(json).length > limits.maxBytes) return "The input is too large. Split it into smaller files."
  if (limits.maxRows !== undefined) {
    const rows = Array.isArray(input)
      ? input
      : input && typeof input === "object"
        ? ((input as { rows?: unknown; grid?: unknown }).rows ?? (input as { grid?: unknown }).grid)
        : null
    if (Array.isArray(rows) && rows.length > limits.maxRows) return `Up to ${limits.maxRows.toLocaleString("en-US")} rows at a time.`
  }
  return null
}

/** Keeps only the named top-level fields, so intermediate workings never leave the server. */
export function shapeResult<T extends object, K extends keyof T>(value: T, keys: readonly K[]): Pick<T, K> {
  const out = {} as Pick<T, K>
  for (const k of keys) if (k in value) out[k] = value[k]
  return out
}

/** Rounds every number in a result to `dp` decimals (display precision), so exact internals aren't exposed. */
export function roundDeep<T>(value: T, dp = 2): T {
  const f = 10 ** dp
  const walk = (v: unknown): unknown => {
    if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * f) / f : v
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
    return v
  }
  return walk(value) as T
}

/**
 * Runs one engine call for a server action: size check, rate limit, the engine,
 * then shaping. Never throws; engine errors become a plain message and are logged
 * by the product (`onError`). `allow` is the product's rate limiter (true = go).
 */
export async function runCompute<I, R, O>(opts: {
  input: I
  limits?: ComputeLimits
  allow: () => Promise<boolean>
  run: (input: I) => R | Promise<R>
  shape: (result: R) => O
  onError?: (e: unknown) => void
}): Promise<ComputeResult<O>> {
  const problem = inputProblem(opts.input, opts.limits)
  if (problem) return { ok: false, error: problem }
  let allowed = false
  try {
    allowed = await opts.allow()
  } catch (e) {
    opts.onError?.(e)
    allowed = false
  }
  if (!allowed) return { ok: false, error: "Too many requests just now. Try again in a minute." }
  try {
    return { ok: true, value: opts.shape(await opts.run(opts.input)) }
  } catch (e) {
    opts.onError?.(e)
    return { ok: false, error: "That could not be worked out. Check the input and try again." }
  }
}

/**
 * Long string literals of an engine module that appear in built browser code.
 * Used by each product's bundle-guard test after `next build`: a server-only
 * engine should leak none (labels moved to their own module are fine).
 */
export function leakedStrings(moduleSource: string, browserCode: string, minLength = 24): string[] {
  const found = new Set<string>()
  const re = /"([^"\\\n]+)"|'([^'\\\n]+)'|`([^`\\$\n]+)`/g
  for (const m of moduleSource.matchAll(re)) {
    const s = m[1] ?? m[2] ?? m[3] ?? ""
    if (s.length >= minLength && browserCode.includes(s)) found.add(s)
  }
  return [...found]
}
