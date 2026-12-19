/**
 * Per-user display preferences that aren't colour theme (next-themes keeps the
 * theme). Saved in this browser's local storage and applied as data attributes
 * on <html>, so CSS can react without a re-render.
 */
export type Density = "comfortable" | "compact"
export type ReduceMotion = "system" | "on" | "off"
export type Appearance = { density: Density; reduceMotion: ReduceMotion }

export const APPEARANCE_KEY = "verexon-appearance"
export const DEFAULT_APPEARANCE: Appearance = { density: "comfortable", reduceMotion: "system" }

export function parseAppearance(raw: string | null | undefined): Appearance {
  if (!raw) return DEFAULT_APPEARANCE
  try {
    const v = JSON.parse(raw) as Partial<Appearance>
    return {
      density: v.density === "compact" ? "compact" : "comfortable",
      reduceMotion: v.reduceMotion === "on" || v.reduceMotion === "off" ? v.reduceMotion : "system",
    }
  } catch {
    return DEFAULT_APPEARANCE
  }
}

export function applyAppearance(a: Appearance, root: HTMLElement = document.documentElement): void {
  root.dataset.density = a.density
  root.dataset.reduceMotion = a.reduceMotion
}

/** Runs before first paint (inlined in the root layout) so there is no flash. */
export const APPEARANCE_BOOT_SCRIPT = `try{var a=JSON.parse(localStorage.getItem(${JSON.stringify(APPEARANCE_KEY)})||"{}");var r=document.documentElement;r.dataset.density=a.density==="compact"?"compact":"comfortable";r.dataset.reduceMotion=a.reduceMotion==="on"||a.reduceMotion==="off"?a.reduceMotion:"system"}catch(e){}`
