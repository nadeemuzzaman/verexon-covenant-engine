// Money formatting. Covenant Engine keeps, tests and certifies figures in US
// dollars; each workspace chooses a display scale (full figures, thousands,
// millions) and may show figures in its display currency at one rate (P18). Pure functions, safe on the server and in the browser. Client
// components get a ready-made set through useMoney() (FormatProvider), so one
// tenant's settings can never bleed into another's server render.

import { NOT_MEANINGFUL } from "@/lib/financial-format"

export type DisplayUnits = "auto" | "full" | "thousands" | "millions"

export type FormatPrefs = {
  currency: string
  units: DisplayUnits
  /** Multiply a US-dollar figure by this to show it in `currency` (1 for USD). */
  factor?: number
}

export const DEFAULT_FORMAT_PREFS: FormatPrefs = { currency: "USD", units: "auto", factor: 1 }

export const UNIT_OPTIONS: { value: DisplayUnits; label: string; hint: string }[] = [
  { value: "auto", label: "Automatic", hint: "Full figures in statements, short form (1.2M) in summaries" },
  { value: "full", label: "Full figures", hint: "1,234,567 everywhere in statements" },
  { value: "thousands", label: "Thousands", hint: "Statements shown in thousands (1,235K)" },
  { value: "millions", label: "Millions", hint: "Statements shown in millions (1.23M)" },
]

const ok = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n)

/** The single reporting currency across all Verexon products. */
export const REPORTING_CURRENCY = "USD"

/**
 * Figures are kept in US dollars. A display currency other than USD is used
 * only with a positive conversion factor; anything else falls back to USD.
 */
export function normalizePrefs(p: Partial<FormatPrefs> | null | undefined): FormatPrefs {
  const units = p?.units && ["auto", "full", "thousands", "millions"].includes(p.units) ? p.units : "auto"
  const factor = typeof p?.factor === "number" && Number.isFinite(p.factor) && p.factor > 0 ? p.factor : null
  if (p?.currency && /^[A-Z]{3}$/.test(p.currency) && p.currency !== REPORTING_CURRENCY && factor !== null) {
    return { currency: p.currency, units, factor }
  }
  return { currency: REPORTING_CURRENCY, units, factor: 1 }
}

function symbolFor(currency: string): { symbol: string; before: boolean } {
  try {
    const parts = new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(1)
    const sym = parts.find((p) => p.type === "currency")?.value ?? currency
    const idx = parts.findIndex((p) => p.type === "currency")
    const intIdx = parts.findIndex((p) => p.type === "integer")
    // Letter codes read better with a space: "AED 1,200" rather than "AED1,200".
    return { symbol: /^[A-Za-z]+$/.test(sym) ? `${sym} ` : sym, before: idx < intIdx }
  } catch {
    return { symbol: `${currency} `, before: true }
  }
}

export type MoneyFormatters = {
  currency: string
  units: DisplayUnits
  /** Statement-grade figure, following the display-units setting. */
  fmtCurrency: (n: number | null | undefined) => string
  /** Always short (1.2M), for tiles, labels and commentary headlines. */
  fmtCurrencyCompact: (n: number | null | undefined) => string
  /** Short axis ticks. */
  fmtAxis: (n: number) => string
  /** "USD", or "USD thousands" when statements are scaled. */
  unitLabel: string
  /** Display units per US dollar (1 when figures are shown in USD). */
  factor: number
}

export function makeMoneyFormatters(input?: Partial<FormatPrefs> | null): MoneyFormatters {
  const prefs = normalizePrefs(input)
  const { symbol, before } = symbolFor(prefs.currency)
  const k = prefs.factor ?? 1
  const wrap = (sign: string, body: string) => (before ? `${sign}${symbol}${body}` : `${sign}${body} ${symbol.trim()}`)

  const compact = (raw: number | null | undefined): string => {
    if (!ok(raw)) return NOT_MEANINGFUL
    const n = raw * k
    const abs = Math.abs(n)
    const sign = n < 0 ? "-" : ""
    if (abs >= 1e9) return wrap(sign, `${(abs / 1e9).toFixed(2)}B`)
    if (abs >= 1e6) return wrap(sign, `${(abs / 1e6).toFixed(1)}M`)
    if (abs >= 1e3) return wrap(sign, `${(abs / 1e3).toFixed(0)}K`)
    return wrap(sign, abs.toFixed(0))
  }

  const full = (raw: number | null | undefined): string => {
    if (!ok(raw)) return NOT_MEANINGFUL
    const n = raw * k
    const sign = n < 0 ? "-" : ""
    const abs = Math.abs(n)
    if (prefs.units === "thousands") return wrap(sign, `${(abs / 1e3).toLocaleString("en-US", { maximumFractionDigits: 0 })}K`)
    if (prefs.units === "millions") return wrap(sign, `${(abs / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}M`)
    return wrap(sign, Math.round(abs).toLocaleString("en-US"))
  }

  const axis = (raw: number): string => {
    if (!Number.isFinite(raw)) return ""
    const n = raw * k
    const abs = Math.abs(n)
    const sign = n < 0 ? "-" : ""
    if (abs >= 1e9) return wrap(sign, `${(abs / 1e9).toFixed(1)}B`)
    if (abs >= 1e6) return wrap(sign, `${(abs / 1e6).toFixed(abs >= 1e7 ? 0 : 1)}M`)
    if (abs >= 1e3) return wrap(sign, `${(abs / 1e3).toFixed(0)}K`)
    return wrap(sign, abs.toFixed(0))
  }

  return {
    currency: prefs.currency,
    units: prefs.units,
    fmtCurrency: full,
    fmtCurrencyCompact: compact,
    fmtAxis: axis,
    unitLabel: prefs.units === "thousands" ? `${prefs.currency} thousands` : prefs.units === "millions" ? `${prefs.currency} millions` : prefs.currency,
    factor: k,
  }
}
