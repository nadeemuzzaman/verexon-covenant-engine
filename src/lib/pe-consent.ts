// Company side of PE Command Center links (interop.md). A fund gives the
// company a one-time code (PE-XXXX-XXXX-XXXX-XXXX). PE stores only its SHA-256,
// so Covenant Engine hashes the code the same way and never stores the code.

import { createHash } from "node:crypto"

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

/** The code as issued, or null when it can't be one. Accepts spaces, lower case and missing dashes. */
export function normalisePeCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[\s-]/g, "")
  const body = raw.startsWith("PE") ? raw.slice(2) : raw
  if (body.length !== 16) return null
  for (const ch of body) if (!ALPHABET.includes(ch)) return null
  return `PE-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}-${body.slice(12, 16)}`
}

/** The hash PE Command Center stores for a code. */
export function hashPeCode(code: string): string {
  return createHash("sha256").update(code, "utf8").digest("hex")
}

/** What an investor sees through an accepted link, in plain words (the PE read list in interop.md). */
export const SHARED_ITEMS = [
  "Approved compliance certificates only: the facility name and test date",
  "For each covenant on those certificates: its name, the result (compliant, breach, not available) and the headroom",
  "When each certificate was approved",
]

export const NOT_SHARED = [
  "Draft, reviewed or withdrawn certificates, and forecast certificates",
  "Financial inputs, EBITDA adjustments, cures, waivers and your notes",
  "Users, settings, the activity log and anything in other companies you belong to",
]

/** True when Supabase says the investor-link functions or PE's tables aren't in the database yet. */
export function isMissingFunction(e: { code?: string; message?: string } | null | undefined): boolean {
  if (!e) return false
  return e.code === "PGRST202" || e.code === "42883" || e.code === "42P01" || /could not find the function|does not exist|pe_links|pe_companies/i.test(e.message ?? "")
}
