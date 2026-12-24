import "server-only"
import { PRODUCT, release } from "./ids"
import { routePattern, safeProps } from "./scrub"

// Usage events from the server only: no browser script, no cookies, no autocapture, no replay.
// Off without NEXT_PUBLIC_POSTHOG_KEY. Do Not Track and Global Privacy Control are honoured.
export type UsageEvent = "page_viewed" | "signed_in" | "signed_up" | "financials_imported" | "certificate_prepared" | "certificate_approved" | "share_link_created" | "excel_exported" | "lender_invited"

export function optedOut(headers: Headers | null | undefined): boolean {
  return headers?.get("dnt") === "1" || headers?.get("sec-gpc") === "1"
}

export function buildCapture(event: UsageEvent, opts: { distinctId?: string | null; path?: string; props?: Record<string, unknown> }, key: string) {
  const id = opts.distinctId ?? null
  return {
    api_key: key,
    event,
    distinct_id: id ?? `anon-${PRODUCT}`,
    properties: {
      product: PRODUCT,
      release: release(),
      $process_person_profile: id !== null,
      ...(opts.path ? { route: routePattern(opts.path) } : {}),
      ...safeProps(opts.props),
    },
  }
}

export async function capture(event: UsageEvent, opts: { distinctId?: string | null; path?: string; props?: Record<string, unknown>; headers?: Headers | null } = {}, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const key = env.NEXT_PUBLIC_POSTHOG_KEY
  const host = env.NEXT_PUBLIC_POSTHOG_HOST || "https://eu.i.posthog.com"
  if (!key || !/^https:\/\/[a-z0-9.-]+$/.test(host) || optedOut(opts.headers)) return false
  try {
    const res = await fetch(`${host}/i/v0/e/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(buildCapture(event, opts, key)),
      signal: AbortSignal.timeout(2000),
    })
    return res.ok
  } catch {
    return false
  }
}
