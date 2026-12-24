"use server"

import { captureError } from "@/lib/observability/sentry"

/** Browser errors reach Sentry through the server, so no Sentry script runs in the page. */
export async function reportClientErrorAction(name: string, message: string, digest: string | undefined, path: string): Promise<void> {
  const e = new Error(String(message ?? "").slice(0, 500))
  e.name = String(name ?? "Error").slice(0, 60)
  await captureError(e, { runtime: "browser", path: String(path ?? "/").slice(0, 200), digest: typeof digest === "string" ? digest : undefined })
}
