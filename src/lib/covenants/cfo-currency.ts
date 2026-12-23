// Currency of figures imported from CFO Suite. CFO Suite keeps a workspace's
// figures in its books currency; Covenant Engine keeps, tests and certifies in
// US dollars. Imported amounts are converted at one rate, the latest daily
// rate, which is recorded on every imported period so the conversion can be
// traced and checked. Pure functions: tested in cfo-currency.test.ts.

// Server only (anti-cloning, audit CFO-06).
import "server-only"
import type { DataIssue, FinancialField } from "@/lib/covenants/types"

export type BooksCurrency =
  | { ok: true; currency: string; /** Units of `currency` per 1 USD; 1 for USD. */ rate: number; date: string | null; source: string | null }
  | { ok: false; message: string }

export function parseBooksCurrency(raw: unknown): BooksCurrency {
  if (raw === null || raw === undefined) return { ok: true, currency: "USD", rate: 1, date: null, source: null }
  if (typeof raw !== "object") return { ok: false, message: "CFO Suite's books currency couldn't be read, so nothing was imported." }
  const r = raw as Record<string, unknown>
  const currency = typeof r.currency === "string" && /^[A-Z]{3}$/.test(r.currency) ? r.currency : null
  if (!currency) return { ok: false, message: "CFO Suite's books currency couldn't be read, so nothing was imported." }
  if (currency === "USD") return { ok: true, currency, rate: 1, date: null, source: null }
  const rate = Number(r.rate)
  if (r.rate === null || r.rate === undefined || !Number.isFinite(rate) || rate <= 0) {
    return { ok: false, message: `CFO Suite keeps these books in ${currency} and no ${currency} exchange rate is available today, so nothing was imported. Try again tomorrow, or upload the figures in US dollars.` }
  }
  return { ok: true, currency, rate, date: typeof r.rate_date === "string" ? r.rate_date.slice(0, 10) : null, source: typeof r.source === "string" ? r.source : null }
}

const fmtDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })

export function rateText(b: Extract<BooksCurrency, { ok: true }>): string {
  const digits = b.rate >= 100 ? 2 : b.rate >= 1 ? 4 : 6
  const r = b.rate.toLocaleString("en-US", { minimumFractionDigits: Math.min(2, digits), maximumFractionDigits: digits })
  return `1 USD = ${r} ${b.currency}${b.date ? `, rate of ${fmtDate(b.date)}` : ""}${b.source ? `, ${b.source}` : ""}`
}

/** Converts every amount to US dollars (2 decimals). Nulls stay null. */
export function toUsd(values: Partial<Record<FinancialField, number | null>>, b: Extract<BooksCurrency, { ok: true }>): Partial<Record<FinancialField, number | null>> {
  if (b.currency === "USD") return values
  const out: Partial<Record<FinancialField, number | null>> = {}
  for (const [k, v] of Object.entries(values) as [FinancialField, number | null][]) {
    out[k] = v === null || v === undefined || !Number.isFinite(v) ? null : Math.round((v / b.rate) * 100) / 100
  }
  return out
}

/** The note kept on each imported period when its figures were converted. */
export function conversionIssue(b: Extract<BooksCurrency, { ok: true }>): DataIssue | null {
  if (b.currency === "USD") return null
  return {
    code: "cfo_currency_converted",
    severity: "warning",
    message: `CFO Suite keeps these books in ${b.currency}. Figures were converted to US dollars at one rate on import (${rateText(b)}). Ratios are unaffected; amount tests such as minimum liquidity depend on the rate.`,
    fix: "If the agreement sets the rate to use (for example the rate at the test date), enter the US dollar figures here instead.",
  }
}
