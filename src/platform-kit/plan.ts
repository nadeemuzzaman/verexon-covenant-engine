/**
 * Verexon platform kit: what a product does when it cannot read the platform's
 * answer about a workspace's plan (audit PLAT-05).
 * Canonical copy: verexon-cfo-suite/platform-kit/. Do not edit a copy by hand.
 *
 * PLATFORM_ENTITLEMENT_MODE (server-only environment variable):
 *   "open" (default, while products are free): a failed lookup lets the user in,
 *          so an outage never locks anyone out.
 *   "closed" (for paid plans): a failed lookup keeps the user out and shows
 *          "We couldn't confirm your plan just now", never "not part of your plan".
 * A successful lookup is always obeyed in both modes.
 */

export type EntitlementMode = "open" | "closed"

export function entitlementMode(raw: string | undefined = process.env.PLATFORM_ENTITLEMENT_MODE): EntitlementMode {
  return raw?.trim().toLowerCase() === "closed" ? "closed" : "open"
}

export type PlanAnswer =
  | { kind: "entitled" }
  | { kind: "not_entitled" }
  /** The platform could not be read; whether to let the user in depends on the mode. */
  | { kind: "unknown"; letIn: boolean }

/** Turn a lookup result (true, false, or null for "could not read") into what the product does. */
export function planAnswer(lookup: boolean | null, mode: EntitlementMode = entitlementMode()): PlanAnswer {
  if (lookup === true) return { kind: "entitled" }
  if (lookup === false) return { kind: "not_entitled" }
  return { kind: "unknown", letIn: mode === "open" }
}

export const PLAN_UNKNOWN_MESSAGE = "We couldn't confirm your plan just now. Please try again in a minute."
