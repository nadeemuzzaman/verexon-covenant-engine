// Contract rule 2 (production-tools-spec.md): nothing that identifies a client, a person or a
// figure leaves for an outside tool. Every string sent to Sentry, PostHog or Upstash passes here.
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const TOKEN = /\b[A-Za-z0-9_-]{24,}\b/g
const NUMBER = /[$€£]?\s?-?\d[\d,.]*(?:\s?(?:k|m|bn|%|x))?/gi
const QUOTED = /(["'`])(?:(?!\1).){1,200}\1/g

/** Error text with ids, emails, tokens, quoted values and numbers replaced. */
export function scrubText(raw: unknown, max = 300): string {
  const s = typeof raw === "string" ? raw : raw instanceof Error ? raw.message : String(raw ?? "")
  return s
    .replace(EMAIL, "[email]")
    .replace(UUID, "[id]")
    .replace(TOKEN, "[token]")
    .replace(QUOTED, "[value]")
    .replace(NUMBER, "[n]")
    .slice(0, max)
}

/** A route pattern, never the real path: ids, tokens and numbers become placeholders; no query. */
export function routePattern(pathname: string): string {
  const path = (pathname.split(/[?#]/)[0] || "/").slice(0, 200)
  return (
    path
      .split("/")
      .map((seg) => {
        if (!seg) return seg
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(seg)) return "[id]"
        if (/^[A-Za-z0-9_-]{20,}$/.test(seg)) return "[token]"
        if (/\d/.test(seg)) return "[n]"
        return /^[a-z][a-z-]{0,40}$/.test(seg) ? seg : "[seg]"
      })
      .join("/") || "/"
  )
}

/** Only small flat properties: counts, types and yes/no. Anything else is dropped. */
export function safeProps(props: Record<string, unknown> | undefined): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  for (const [k, v] of Object.entries(props ?? {})) {
    if (!/^[a-z_]{1,40}$/.test(k)) continue
    if (typeof v === "boolean") out[k] = v
    else if (typeof v === "number" && Number.isInteger(v) && Math.abs(v) < 100000) out[k] = v
    else if (typeof v === "string" && /^[a-z_-]{1,30}$/.test(v)) out[k] = v
  }
  return out
}
