// Rate limits (product-principles.md). Sign-in and the other auth forms run
// on the server, so Supabase sees this server's address, not the visitor's;
// these limits use the visitor's address from the platform headers and the
// account or user instead. Keys are SHA-256 hashes, so no address or email is
// stored. If the database can't be reached the attempt is let through and a
// warning is logged: a missing limiter must never lock everyone out.
//
// COV-07: the database holds each bucket's limit and window (cov_0019) and
// keys per-user buckets on the signed-in user itself. Keys for the other
// buckets (an email, an address) are an HMAC with COV_RATE_LIMIT_SECRET, a
// server-only secret, so knowing someone's email is not enough to compute the
// key that would lock them out. Without the secret the key falls back to the
// earlier public SHA-256 form and a warning is logged once, except on the
// production deployment (COV-R9-01): there the buckets keyed on an email are
// skipped (the address buckets stay), so a missing secret can't bring back the
// lockout by a known email, and platform admins see the gap on the admin page.

import { createHash, createHmac } from "node:crypto"
import { headers } from "next/headers"
import type { CovDb } from "@/lib/supabase/auth"
import { upstashAllows } from "@/lib/observability/upstash"

export type Bucket = "sign_in_ip" | "sign_in_account" | "sign_up_ip" | "email_ip" | "email_account" | "import_user" | "share_create_user" | "share_view_ip" | "pe_code_user"

/** Limit and window (seconds) per bucket. The database's copy (cov_private.rate_limits) decides; keep both equal. */
export const LIMITS: Record<Bucket, { limit: number; window: number }> = {
  sign_in_ip: { limit: 30, window: 900 },
  sign_in_account: { limit: 8, window: 900 },
  sign_up_ip: { limit: 5, window: 3600 },
  email_ip: { limit: 10, window: 3600 },
  email_account: { limit: 3, window: 3600 },
  import_user: { limit: 30, window: 3600 },
  share_create_user: { limit: 20, window: 3600 },
  share_view_ip: { limit: 60, window: 600 },
  pe_code_user: { limit: 20, window: 3600 },
}

let warned = false
/** The server-held secret for rate-limit keys, or null when it isn't set (or is too short to be one). */
export function rateSecret(): string | null {
  const v = process.env.COV_RATE_LIMIT_SECRET?.trim() ?? ""
  if (v.length >= 32) return v
  if (!warned) {
    warned = true
    console.warn("[covenant-engine][rate-limit] COV_RATE_LIMIT_SECRET is not set (32+ characters); rate-limit keys use the public hash.")
  }
  return null
}

/** Buckets keyed on an email, which anyone who knows the email could compute without the secret. */
export const ACCOUNT_BUCKETS: ReadonlySet<Bucket> = new Set(["sign_in_account", "email_account"])

/** The production deployment (Vercel sets VERCEL_ENV; COV_PRODUCTION=1 forces it elsewhere). */
export function isProductionDeployment(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.VERCEL_ENV === "production" || env.COV_PRODUCTION === "1"
}

/** True on the production deployment when the secret is missing (shown to platform admins). */
export function rateSecretMissingInProduction(env: NodeJS.ProcessEnv = process.env): boolean {
  return isProductionDeployment(env) && rateSecret() === null
}

let warnedSkip = false
/** COV-R9-01: in production without the secret, email-keyed buckets are not used at all. */
export function skipBucket(bucket: Bucket, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!ACCOUNT_BUCKETS.has(bucket) || !rateSecretMissingInProduction(env)) return false
  if (!warnedSkip) {
    warnedSkip = true
    console.error("[covenant-engine][rate-limit] COV_RATE_LIMIT_SECRET is missing in production: per-account limits are off until it is set (address limits still apply).")
  }
  return true
}

export const rateKey = (bucket: Bucket, value: string, secret: string | null = rateSecret()) => {
  const input = `verexon-cov:${bucket}:${value.trim().toLowerCase()}`
  return secret ? createHmac("sha256", secret).update(input, "utf8").digest("hex") : createHash("sha256").update(input, "utf8").digest("hex")
}

/** The visitor's address as the hosting platform reports it. */
export async function clientIp(): Promise<string> {
  const h = await headers()
  const first = (v: string | null) => v?.split(",")[0]?.trim() || ""
  return first(h.get("x-vercel-forwarded-for")) || first(h.get("x-real-ip")) || first(h.get("x-forwarded-for")) || "unknown"
}

/** Counts one attempt; false once the bucket is over its limit. */
export async function rateHit(db: CovDb, bucket: Bucket, value: string): Promise<boolean> {
  if (skipBucket(bucket)) return true
  const { limit, window } = LIMITS[bucket]
  // Upstash is a fast first gate (production-tools-spec.md); the database below stays the authority.
  if (!(await upstashAllows(bucket, rateKey(bucket, value), limit, window))) return false
  const { data, error } = await db.rpc("cov_rate_hit", { p_bucket: bucket, p_key: rateKey(bucket, value), p_limit: limit, p_window: window })
  if (error) {
    console.warn("[covenant-engine][rate-limit] check failed, allowing:", bucket, error.code)
    return true
  }
  return data !== false
}

/** Reads without counting; true while the bucket is over its limit. */
export async function rateBlocked(db: CovDb, bucket: Bucket, value: string): Promise<boolean> {
  if (skipBucket(bucket)) return false
  const { limit, window } = LIMITS[bucket]
  const { data, error } = await db.rpc("cov_rate_blocked", { p_bucket: bucket, p_key: rateKey(bucket, value), p_limit: limit, p_window: window })
  if (error) {
    console.warn("[covenant-engine][rate-limit] read failed, allowing:", bucket, error.code)
    return false
  }
  return data === true
}

export const minutes = (bucket: Bucket) => Math.round(LIMITS[bucket].window / 60)
