// Rate limits (product-principles.md). Sign-in and the other auth forms run
// on the server, so Supabase sees this server's address, not the visitor's;
// these limits use the visitor's address from the platform headers and the
// account or user instead. Keys are SHA-256 hashes, so no address or email is
// stored. If the database can't be reached the attempt is let through and a
// warning is logged: a missing limiter must never lock everyone out.

import { createHash } from "node:crypto"
import { headers } from "next/headers"
import type { CovDb } from "@/lib/supabase/auth"

export type Bucket = "sign_in_ip" | "sign_in_account" | "sign_up_ip" | "email_ip" | "email_account" | "import_user" | "share_create_user" | "share_view_ip" | "pe_code_user"

/** Limit and window (seconds) per bucket. */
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

export const rateKey = (bucket: Bucket, value: string) => createHash("sha256").update(`verexon-cov:${bucket}:${value.trim().toLowerCase()}`, "utf8").digest("hex")

/** The visitor's address as the hosting platform reports it. */
export async function clientIp(): Promise<string> {
  const h = await headers()
  const first = (v: string | null) => v?.split(",")[0]?.trim() || ""
  return first(h.get("x-vercel-forwarded-for")) || first(h.get("x-real-ip")) || first(h.get("x-forwarded-for")) || "unknown"
}

/** Counts one attempt; false once the bucket is over its limit. */
export async function rateHit(db: CovDb, bucket: Bucket, value: string): Promise<boolean> {
  const { limit, window } = LIMITS[bucket]
  const { data, error } = await db.rpc("cov_rate_hit", { p_bucket: bucket, p_key: rateKey(bucket, value), p_limit: limit, p_window: window })
  if (error) {
    console.warn("[covenant-engine][rate-limit] check failed, allowing:", bucket, error.code)
    return true
  }
  return data !== false
}

/** Reads without counting; true while the bucket is over its limit. */
export async function rateBlocked(db: CovDb, bucket: Bucket, value: string): Promise<boolean> {
  const { limit, window } = LIMITS[bucket]
  const { data, error } = await db.rpc("cov_rate_blocked", { p_bucket: bucket, p_key: rateKey(bucket, value), p_limit: limit, p_window: window })
  if (error) {
    console.warn("[covenant-engine][rate-limit] read failed, allowing:", bucket, error.code)
    return false
  }
  return data === true
}

export const minutes = (bucket: Bucket) => Math.round(LIMITS[bucket].window / 60)
