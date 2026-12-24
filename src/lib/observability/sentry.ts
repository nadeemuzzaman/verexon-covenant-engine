import "server-only"
import { PRODUCT, release } from "./ids"
import { routePattern, scrubText } from "./scrub"

// Errors to Sentry without the SDK: one store request from the server, so no browser script,
// no CSP host, no session replay and no request data. Off without NEXT_PUBLIC_SENTRY_DSN.
type Dsn = { url: string; key: string }
export function parseDsn(raw: string | undefined): Dsn | null {
  if (!raw) return null
  try {
    const u = new URL(raw)
    const project = u.pathname.replace(/^\//, "")
    if (u.protocol !== "https:" || !u.username || !/^\d+$/.test(project)) return null
    return { url: `https://${u.host}/api/${project}/store/`, key: u.username }
  } catch {
    return null
  }
}

const EXPECTED = /NEXT_REDIRECT|NEXT_NOT_FOUND|NEXT_HTTP_ERROR|AbortError|aborted/i

export function buildEvent(err: unknown, where: { runtime: "server" | "edge" | "browser"; path?: string; digest?: string }) {
  const e = err instanceof Error ? err : new Error(String(err))
  const frames = (e.stack ?? "")
    .split("\n")
    .slice(1, 12)
    .map((l) => l.trim().match(/at (?:(.+?) )?\(?(.+?):(\d+):\d+\)?$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ function: scrubText(m[1] ?? "?", 80), filename: m[2].replace(/^.*\/(\.next|src|node_modules)\//, "$1/").slice(0, 120), lineno: Number(m[3]) }))
    .reverse()
  return {
    platform: "javascript",
    level: "error",
    release: release(),
    environment: process.env.VERCEL_ENV ?? "development",
    tags: { product: PRODUCT, runtime: where.runtime, route: where.path ? routePattern(where.path) : "unknown", ...(where.digest ? { digest: where.digest.slice(0, 40) } : {}) },
    exception: { values: [{ type: scrubText(e.name, 60), value: scrubText(e.message), stacktrace: { frames } }] },
  }
}

export async function captureError(err: unknown, where: { runtime: "server" | "edge" | "browser"; path?: string; digest?: string }, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const dsn = parseDsn(env.NEXT_PUBLIC_SENTRY_DSN)
  if (!dsn) return false
  const msg = err instanceof Error ? `${err.name} ${err.message} ${(err as { digest?: string }).digest ?? ""}` : String(err)
  if (EXPECTED.test(msg)) return false
  try {
    const res = await fetch(dsn.url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-sentry-auth": `Sentry sentry_version=7, sentry_client=verexon-cov/1.0, sentry_key=${dsn.key}` },
      body: JSON.stringify(buildEvent(err, where)),
      signal: AbortSignal.timeout(2500),
    })
    return res.ok
  } catch {
    return false
  }
}
