// Reads a secret: server code only (a build-time "server-only" import needs a new package here).
if (typeof window !== "undefined") throw new Error("signup-ticket is server-only")
import { createHmac } from "node:crypto"

/**
 * Sign-up guard (platform_0015, audit PLAT-07). After this product's own checks pass,
 * the server signs the sign-up: an HMAC-SHA256 of the email, the product and a
 * 15-minute expiry, made with SIGNUP_GUARD_SECRET (a sign-up secret that can do
 * nothing else; no database key is needed). The fields go into the sign-up's profile
 * data; Supabase Auth's "before user created" hook makes the account only when the
 * signature is right and fresh, then the database removes them from the profile.
 * Without the secret this returns no fields; the sign-up still goes ahead and is
 * refused only once the hook is switched on.
 */
export function signupProof(email: string, app: string, now: number = Date.now()): { signup_proof?: string; signup_exp?: string } {
  const hex = process.env.SIGNUP_GUARD_SECRET?.trim()
  if (!hex || !/^[0-9a-f]{64}$/i.test(hex)) {
    console.warn(`[signup] SIGNUP_GUARD_SECRET is not set, so the ${app} sign-up is not signed`)
    return {}
  }
  const exp = String(Math.floor(now / 1000) + 15 * 60)
  const message = `${email.trim().toLowerCase()}|${app}|${exp}`
  const signup_proof = createHmac("sha256", Buffer.from(hex, "hex")).update(message, "utf8").digest("hex")
  return { signup_proof, signup_exp: exp }
}

/** True when Supabase Auth refused the account in the sign-up hook (no valid signature). */
export function refusedBySignupGuard(error: { status?: number } | null | undefined): boolean {
  return !!error && error.status === 403
}

export const SIGNUP_GUARD_MESSAGE = "We couldn't create the account just now. Please try again in a moment."
