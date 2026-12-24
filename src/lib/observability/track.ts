import "server-only"
import { after } from "next/server"
import { headers } from "next/headers"
import { pseudonym } from "./ids"
import { capture, type UsageEvent } from "./posthog"

/** Records a usage event after the response is sent; never slows or breaks the action. */
export function track(event: UsageEvent, userId?: string | null, props?: Record<string, unknown>): void {
  try {
    after(async () => {
      const h = await headers().catch(() => null)
      await capture(event, { distinctId: pseudonym("user", userId), props, headers: h })
    })
  } catch {
    // outside a request (tests, scripts): nothing to record
  }
}
