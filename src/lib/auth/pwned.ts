import { createHash } from "node:crypto"

/**
 * Leaked-password check (Have I Been Pwned "Pwned Passwords", k-anonymity).
 * Only the first five characters of the password's SHA-1 hash leave the
 * server; the full password and hash never do. Supabase's own leaked-password
 * protection needs a paid plan, so the app checks on sign-up and on password
 * change instead.
 *
 * Returns true when the password appears in known breaches, false when it
 * doesn't, and null when the check couldn't run (the caller then lets the
 * user through rather than block sign-up on an outside service).
 */
export async function isPwnedPassword(
  password: string,
  fetcher: typeof fetch = fetch,
  timeoutMs = 3000,
): Promise<boolean | null> {
  const hash = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase()
  const prefix = hash.slice(0, 5)
  const suffix = hash.slice(5)
  try {
    const res = await fetcher(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "Add-Padding": "true", "User-Agent": "verexon-covenant-engine" },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    })
    if (!res.ok) return null
    return rangeContains(await res.text(), suffix)
  } catch {
    return null
  }
}

/** True when the range response lists the suffix with a count above zero (padding rows have count 0). */
export function rangeContains(body: string, suffix: string): boolean {
  for (const line of body.split(/\r?\n/)) {
    const [s, count] = line.trim().split(":")
    if (s && s.toUpperCase() === suffix && Number(count) > 0) return true
  }
  return false
}

export const PWNED_MESSAGE =
  "This password has appeared in a known data breach, so attackers try it first. Choose a different one."
