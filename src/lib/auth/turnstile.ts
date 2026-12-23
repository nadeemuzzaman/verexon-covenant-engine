// Reads a secret: server code only (a build-time "server-only" import needs a new package here).
if (typeof window !== "undefined") throw new Error("turnstile is server-only")

const VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify"

/** Turnstile is on only when both keys are set, so a half-done setup never locks sign-up. */
export function turnstileOn(): boolean {
  return !!(process.env.TURNSTILE_SECRET_KEY?.trim() && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim())
}

/**
 * Checks the Turnstile token from the sign-up form with Cloudflare (audit PLAT-06).
 * True when Turnstile is off. When it is on, anything but a confirmed pass for this
 * action is a refusal, including Cloudflare not answering within five seconds.
 */
export async function verifyTurnstile(token: unknown, ip?: string | null, action = "signup"): Promise<boolean> {
  if (!turnstileOn()) return true
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) return false
  try {
    const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!.trim(), response: token })
    if (ip) body.set("remoteip", ip)
    const res = await fetch(VERIFY, { method: "POST", body, signal: AbortSignal.timeout(5000), cache: "no-store" })
    const out = (await res.json()) as { success?: unknown; action?: unknown }
    return out.success === true && (out.action === undefined || out.action === action)
  } catch (e) {
    console.error("[turnstile] check failed:", e instanceof Error ? e.message : e)
    return false
  }
}

export const TURNSTILE_MESSAGE = "Please complete the check above the button and try again."
