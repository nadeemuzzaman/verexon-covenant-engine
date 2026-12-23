// Server-side assembly of a forward headroom run (F13): the borrower's actual
// periods, the chosen scenario (a preset or a saved scenario) and the
// projected periods built from it. Used by the Forward headroom page and by the
// actions that save a forward certificate or write the projected periods.

import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { getWorkspaceData } from "@/lib/data"
import { FORECAST_NOTE, PRESETS, applyPreset, baseline, project, readDrivers, type Baseline, type Drivers, type PresetKey } from "@/lib/covenants/forecast"
import type { FinancialPeriod } from "@/lib/covenants/types"

export type SavedScenario = { id: string; borrowerId: string; name: string; drivers: Drivers }

export type ForecastRun = {
  base: Baseline
  drivers: Drivers
  scenarioName: string
  scenarioNote: string
  /** Actual periods followed by the forecast quarters. */
  periods: FinancialPeriod[]
  forecast: FinancialPeriod[]
}

export async function savedScenarios(borrowerId: string): Promise<SavedScenario[]> {
  const db = await createSupabaseServerClient()
  if (!db) return []
  const { data } = await db.from("cov_scenarios").select("id, borrower_id, name, drivers").eq("borrower_id", borrowerId).order("created_at")
  return (data ?? []).map((r) => ({ id: String(r.id), borrowerId: String(r.borrower_id), name: String(r.name), drivers: r.drivers as Drivers }))
}

/** Runs the forecast for a borrower. `scenario` is a preset key or a saved scenario id. */
export async function runForecast(borrowerId: string, scenario: string, saved?: SavedScenario[]): Promise<ForecastRun | { error: string }> {
  const data = await getWorkspaceData()
  if (!data) return { error: "Your session has ended. Sign in again." }
  const actual = data.periods.filter((p) => p.borrowerId === borrowerId && !p.isProjection)
  const base = baseline(actual, data.facilities.filter((f) => f.borrowerId === borrowerId))
  if ("error" in base) return base
  let drivers: Drivers
  let scenarioName: string
  let scenarioNote: string
  if (scenario in PRESETS) {
    const p = PRESETS[scenario as PresetKey]
    drivers = applyPreset(base.drivers, scenario as PresetKey)
    scenarioName = p.name
    scenarioNote = p.note
  } else {
    const list = saved ?? (await savedScenarios(borrowerId))
    const s = list.find((x) => x.id === scenario)
    if (!s) return { error: "That scenario wasn't found. It may have been deleted." }
    drivers = readDrivers(s.drivers, base.drivers)
    scenarioName = s.name
    scenarioNote = "Saved scenario with the drivers shown."
  }
  const forecast = project(base, drivers, borrowerId)
  return { base, drivers, scenarioName, scenarioNote: `${scenarioNote} ${FORECAST_NOTE}`, periods: [...actual, ...forecast], forecast }
}
