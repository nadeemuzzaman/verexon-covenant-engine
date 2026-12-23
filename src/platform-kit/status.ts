/**
 * Verexon platform kit: product status for the suite home (merge stage 3).
 * Canonical copy: verexon-cfo-suite/platform-kit/. Do not edit a copy by hand.
 *
 * buildStatus() shapes a product's own headline numbers into the contract that
 * platform.publish_status() enforces (platform_0010), so a bad value is dropped
 * here instead of failing in the database. publishStatus() never throws: a
 * missing platform function or any error is logged and ignored, so publishing
 * can never block a page.
 */

import { safePath, type Tone } from "./suite-home"

export interface StatusInput {
  headline: string
  tone?: Tone
  figures?: { label: string; value: string; tone?: Tone }[]
  attention?: { label: string; tone: Tone; path: string }[]
}

export interface StatusPayload {
  p_headline: string
  p_tone: Tone
  p_figures: { label: string; value: string; tone: Tone }[]
  p_attention: { label: string; tone: Tone; path: string }[]
}

const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, " ").trim()
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t
}
const isTone = (v: unknown): v is Tone => v === "ok" || v === "watch" || v === "act"

export function buildStatus(input: StatusInput): StatusPayload | null {
  const headline = clip(input.headline ?? "", 120)
  if (!headline) return null
  const figures = (input.figures ?? [])
    .map((f) => ({ label: clip(f.label ?? "", 60), value: clip(f.value ?? "", 40), tone: isTone(f.tone) ? f.tone : "ok" as Tone }))
    .filter((f) => f.label && f.value)
    .slice(0, 4)
  const attention = (input.attention ?? [])
    .map((a) => ({ label: clip(a.label ?? "", 60), tone: a.tone, path: safePath(a.path) }))
    .filter((a): a is { label: string; tone: Tone; path: string } => Boolean(a.label) && isTone(a.tone) && a.path !== null)
    .slice(0, 5)
  // The card's tone is the worst of its own tone and its attention items.
  const worst = attention.some((a) => a.tone === "act") ? "act" : attention.some((a) => a.tone === "watch") ? "watch" : "ok"
  const own = isTone(input.tone) ? input.tone : "ok"
  const rank = { ok: 0, watch: 1, act: 2 } as const
  const tone: Tone = rank[own] >= rank[worst] ? own : worst
  return { p_headline: headline, p_tone: tone, p_figures: figures, p_attention: attention }
}

/** Calls the product's own publish function; any error is logged and swallowed. */
export async function publishStatus(
  call: (payload: StatusPayload) => PromiseLike<{ error: { message: string } | null }>,
  input: StatusInput,
  tag: string,
): Promise<boolean> {
  try {
    const payload = buildStatus(input)
    if (!payload) return false
    const { error } = await call(payload)
    if (error) {
      console.error(`[${tag}][suite status] not published:`, error.message)
      return false
    }
    return true
  } catch (e) {
    console.error(`[${tag}][suite status] not published:`, e instanceof Error ? e.message : e)
    return false
  }
}

/** Short money text for headlines: $1.2m, $48.2m, $950k. */
export function shortUsd(n: number): string {
  if (!Number.isFinite(n)) return "n/a"
  const sign = n < 0 ? "-" : ""
  const a = Math.abs(n)
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(1)}bn`
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(1)}m`
  if (a >= 1e3) return `${sign}$${Math.round(a / 1e3)}k`
  return `${sign}$${Math.round(a)}`
}
