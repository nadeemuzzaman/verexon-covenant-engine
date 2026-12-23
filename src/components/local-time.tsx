"use client"

// A timestamp in the reader's own time zone. The server renders it in UTC
// (it can't know the reader's zone); the browser then shows the local time
// with its zone name, so "10:58 UTC" reads as "15:58 PKT" in Karachi.

import { useSyncExternalStore } from "react"

const noop = () => () => {}

type Style = "datetime" | "short"

function format(iso: string, style: Style, timeZone?: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const opts: Intl.DateTimeFormatOptions =
    style === "short"
      ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short", timeZone }
      : { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short", timeZone }
  return d.toLocaleString("en-GB", opts)
}

export function LocalTime({ iso, style = "datetime", className }: { iso: string; style?: Style; className?: string }) {
  // false on the server and during hydration, true once in the browser.
  const inBrowser = useSyncExternalStore(noop, () => true, () => false)
  const text = format(iso, style, inBrowser ? undefined : "UTC")
  return (
    <time className={className} dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  )
}
