"use client"

import { useEffect } from "react"
import { reportClientErrorAction } from "@/app/error-report-actions"

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientErrorAction(error.name, error.message, error.digest, window.location.pathname).catch(() => {})
  }, [error])
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-sm text-muted-foreground">The page couldn&apos;t load. Your data is safe. Try again, and if it keeps happening, write to us.</p>
      <button type="button" onClick={reset} className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted">
        Try again
      </button>
    </main>
  )
}
