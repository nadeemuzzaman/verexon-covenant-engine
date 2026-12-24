"use client"

import { useEffect, useRef } from "react"

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string
  reset: (id?: string) => void
  remove: (id?: string) => void
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"

/**
 * Cloudflare Turnstile check on the sign-up form (audit PLAT-06). Shows nothing until
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY is set at build time. The widget adds a hidden
 * cf-turnstile-response field; the server checks it with Cloudflare before the account
 * is created. A token works once, so the widget resets after each submit.
 */
export function TurnstileField({ action = "signup" }: { action?: string }) {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (!siteKey || !el) return
    const w = window as unknown as { turnstile?: TurnstileApi }
    let id: string | undefined
    let gone = false
    const render = () => {
      if (gone || !w.turnstile || id) return
      id = w.turnstile.render(el, { sitekey: siteKey, action, theme: "auto", "refresh-expired": "auto" })
    }
    if (w.turnstile) render()
    else {
      let s = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`)
      if (!s) {
        s = document.createElement("script")
        s.src = SCRIPT
        s.async = true
        document.head.appendChild(s)
      }
      s.addEventListener("load", render)
    }
    const form = el.closest("form")
    const onSubmit = () => setTimeout(() => { if (id) w.turnstile?.reset(id) }, 0)
    form?.addEventListener("submit", onSubmit)
    return () => {
      gone = true
      form?.removeEventListener("submit", onSubmit)
      if (id) w.turnstile?.remove(id)
    }
  }, [siteKey, action])
  if (!siteKey) return null
  return <div ref={box} className="min-h-[65px]" />
}
