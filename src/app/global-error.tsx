"use client"

import { useEffect } from "react"
import { reportClientErrorAction } from "@/app/error-report-actions"

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientErrorAction(error.name, error.message, error.digest, window.location.pathname).catch(() => {})
  }, [error])
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0 }}>
        <main style={{ maxWidth: 420, textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 20 }}>Something went wrong</h1>
          <p style={{ fontSize: 14 }}>The page couldn&apos;t load. Your data is safe. Try again, and if it keeps happening, write to us.</p>
          <button type="button" onClick={reset} style={{ padding: "8px 16px", fontSize: 14 }}>Try again</button>
        </main>
      </body>
    </html>
  )
}
