/**
 * Verexon platform kit: suite onboarding (merge stage 3).
 * Canonical copy: verexon-cfo-suite/platform-kit/. Do not edit a copy by hand.
 *
 * The first step in each product, shown on the suite home until that product has
 * published its first summary for the workspace (which only happens once it has
 * real figures). Paths are routes that exist in each product; links always go to
 * the product's own address.
 */

import { safePath, type SuiteHome } from "./suite-home"

export interface FirstStep {
  label: string
  path: string
}

/** One first step per product, keyed by platform.apps.key. */
export const FIRST_STEPS: Record<string, FirstStep> = {
  cfo_suite: { label: "Upload your first financial statements", path: "/financial-statements/upload" },
  covenant_engine: { label: "Add your first facility and its covenants", path: "/facilities/new" },
  war_room: { label: "Open your first mandate", path: "/deals" },
  pe_command_center: { label: "Set up your fund and bring in its figures", path: "/portfolio/data" },
}

export interface OnboardingStep {
  appKey: string
  appName: string
  workspaceName: string
  label: string
  href: string
  done: boolean
}

export interface Onboarding {
  steps: OnboardingStep[]
  done: number
  total: number
}

/**
 * Steps for every card on the suite home, in card order. Returns null when every
 * product has published a summary (nothing left to start), so the page shows no
 * checklist to someone who is already set up.
 */
export function suiteOnboarding(home: SuiteHome): Onboarding | null {
  const steps: OnboardingStep[] = []
  for (const c of home.cards) {
    const step = FIRST_STEPS[c.appKey]
    const path = step ? safePath(step.path) : null
    if (!step || !path) continue
    const origin = new URL(c.href).origin
    steps.push({
      appKey: c.appKey,
      appName: c.appName,
      workspaceName: c.workspaceName,
      label: step.label,
      href: origin + path,
      done: c.headline !== null,
    })
  }
  const done = steps.filter((s) => s.done).length
  if (steps.length === 0 || done === steps.length) return null
  return { steps, done, total: steps.length }
}
