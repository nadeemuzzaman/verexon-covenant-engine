// Server and edge errors go to Sentry through src/lib/observability/sentry.ts (off without its DSN).
export async function onRequestError(err: unknown, request: { path: string }) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  const { captureError } = await import("@/lib/observability/sentry")
  await captureError(err, { runtime: "server", path: request.path, digest: (err as { digest?: string })?.digest })
}
