import "server-only"
import { createHmac } from "node:crypto"

// A fast first gate in front of the database limits (which stay the authority). Off without both
// Upstash settings; any Upstash failure answers "go on to the database check".
export function gateKey(bucket: string, key: string, env: NodeJS.ProcessEnv = process.env): string {
  const scope = env.VERCEL_ENV === "production" ? "prod" : "dev"
  const secret = env.UPSTASH_REDIS_REST_TOKEN ?? ""
  return `cov:${scope}:${bucket}:${createHmac("sha256", secret).update(key).digest("hex").slice(0, 40)}`
}

/** false only when Upstash itself counts this key over the limit in the window; true otherwise. */
export async function upstashAllows(bucket: string, key: string, limit: number, windowSeconds: number, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const url = env.UPSTASH_REDIS_REST_URL
  const token = env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token || !/^https:\/\/[a-z0-9.-]+\.upstash\.io\/?$/.test(url)) return true
  const k = gateKey(bucket, key, env)
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify([["INCR", k], ["EXPIRE", k, String(windowSeconds), "NX"]]),
      signal: AbortSignal.timeout(800),
    })
    if (!res.ok) return true
    const out = (await res.json()) as { result?: unknown }[]
    const hits = Number(out?.[0]?.result)
    return !Number.isFinite(hits) || hits <= limit
  } catch {
    return true
  }
}
