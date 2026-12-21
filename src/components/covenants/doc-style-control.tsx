"use client"

// Document style for compliance certificates (same as the CFO Suite board
// pack): dark on screen by default, so the page sits with the rest of the
// suite; light in the PDF by default, because lenders print and file it. Each
// can be switched, and the choice is kept on this device. Applies to the
// element marked data-doc-root: light uses the .document-surface tokens.

import { useEffect, useSyncExternalStore } from "react"
import { cn } from "@/lib/utils"

type Style = "dark" | "light"
const SCREEN_KEY = "verexon.docStyle.screen"
const PRINT_KEY = "verexon.docStyle.print"

function read(key: string, fallback: Style): Style {
  try {
    const v = window.localStorage.getItem(key)
    return v === "dark" || v === "light" ? v : fallback
  } catch {
    return fallback
  }
}

function apply(style: Style) {
  const el = document.querySelector<HTMLElement>("[data-doc-root]")
  if (!el) return
  el.classList.toggle("dark", style === "dark")
  el.classList.toggle("document-surface", style === "light")
  el.dataset.docStyle = style
}

function Segmented({ label, value, onChange }: { label: string; value: Style; onChange: (s: Style) => void }) {
  return (
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="flex rounded-md border border-line p-0.5">
        {(["dark", "light"] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={value === s}
            onClick={() => onChange(s)}
            className={cn("rounded px-2 py-0.5 capitalize transition-colors", value === s ? "bg-muted text-foreground" : "hover:text-foreground")}
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  )
}

const listeners = new Set<() => void>()
function subscribe(fn: () => void) {
  listeners.add(fn)
  window.addEventListener("storage", fn)
  return () => {
    listeners.delete(fn)
    window.removeEventListener("storage", fn)
  }
}

function save(key: string, v: Style) {
  try {
    window.localStorage.setItem(key, v)
  } catch {
    // storage unavailable: the choice lasts until the page reloads
  }
  listeners.forEach((fn) => fn())
}

export function DocStyleControl() {
  const screen = useSyncExternalStore(subscribe, () => read(SCREEN_KEY, "dark"), () => "dark" as Style)
  const print = useSyncExternalStore(subscribe, () => read(PRINT_KEY, "light"), () => "light" as Style)

  useEffect(() => {
    apply(screen)
  }, [screen])

  useEffect(() => {
    const before = () => {
      apply(print)
      document.documentElement.classList.toggle("print-doc-dark", print === "dark")
    }
    const after = () => {
      apply(screen)
      document.documentElement.classList.remove("print-doc-dark")
    }
    window.addEventListener("beforeprint", before)
    window.addEventListener("afterprint", after)
    return () => {
      window.removeEventListener("beforeprint", before)
      window.removeEventListener("afterprint", after)
    }
  }, [screen, print])

  return (
    <div className="flex flex-wrap items-center gap-3" data-print-hide>
      <Segmented
        label="On screen"
        value={screen}
        onChange={(s) => save(SCREEN_KEY, s)}
      />
      <Segmented
        label="PDF"
        value={print}
        onChange={(s) => save(PRINT_KEY, s)}
      />
    </div>
  )
}
