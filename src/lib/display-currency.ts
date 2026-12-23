// Display currency (feature log P18). Figures are kept, tested and certified
// in US dollars; a workspace may show them in its display currency (the same
// setting CFO Suite uses), converted at one rate: the latest daily rate
// stored by the platform, with its date and source shown beside the figures.
// Multiplying every figure by one rate keeps every ratio, headroom percentage
// and pass or fail result exactly as in US dollars.

import { cache } from "react"
import { createSupabaseServerClient } from "@/lib/supabase/auth"
import { REPORTING_CURRENCY } from "@/lib/format-prefs"

export type DisplayCurrency = {
  currency: string
  /** Multiply a US-dollar figure by this. 1 for USD. */
  factor: number
  /** Rate date (YYYY-MM-DD) and source, or null for USD. */
  date: string | null
  source: string | null
  /** The chosen currency, when it couldn't be used and figures fall back to USD. */
  unavailable: string | null
}

export const USD_DISPLAY: DisplayCurrency = { currency: REPORTING_CURRENCY, factor: 1, date: null, source: null, unavailable: null }

/** Turns the database answer into a safe display currency; anything doubtful falls back to USD. */
export function parseDisplayCurrency(raw: unknown): DisplayCurrency {
  if (!raw || typeof raw !== "object") return USD_DISPLAY
  const r = raw as Record<string, unknown>
  const currency = typeof r.currency === "string" && /^[A-Z]{3}$/.test(r.currency) ? r.currency : REPORTING_CURRENCY
  if (currency === REPORTING_CURRENCY) return USD_DISPLAY
  const factor = Number(r.rate)
  if (r.rate === null || r.rate === undefined || !Number.isFinite(factor) || factor <= 0) return { ...USD_DISPLAY, unavailable: currency }
  return {
    currency,
    factor,
    date: typeof r.rate_date === "string" ? r.rate_date.slice(0, 10) : null,
    source: typeof r.source === "string" ? r.source : null,
    unavailable: null,
  }
}

/** "1 USD = 3.6725 AED", with enough digits to check by hand. */
export function describeRate(d: DisplayCurrency): string {
  const f = d.factor
  const digits = f >= 100 ? 2 : f >= 1 ? 4 : 6
  return `1 USD = ${f.toLocaleString("en-US", { minimumFractionDigits: Math.min(2, digits), maximumFractionDigits: digits })} ${d.currency}`
}

/** The signed-in workspace's display currency. Cached for one request; USD on any error. */
export const getDisplayCurrency = cache(async (): Promise<DisplayCurrency> => {
  const supabase = await createSupabaseServerClient()
  if (!supabase) return USD_DISPLAY
  const { data, error } = await supabase.rpc("cov_display_currency")
  if (error) {
    console.error("[covenant-engine][display-currency]", error.message)
    return USD_DISPLAY
  }
  return parseDisplayCurrency(data)
})
