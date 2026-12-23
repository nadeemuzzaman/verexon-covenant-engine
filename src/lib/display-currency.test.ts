import { describe, expect, it } from "vitest"
import { describeRate, parseDisplayCurrency, USD_DISPLAY } from "./display-currency"
import { makeMoneyFormatters, normalizePrefs } from "./format-prefs"

describe("parseDisplayCurrency", () => {
  it("falls back to USD on empty or doubtful answers", () => {
    expect(parseDisplayCurrency(null)).toEqual(USD_DISPLAY)
    expect(parseDisplayCurrency({ currency: "usd" })).toEqual(USD_DISPLAY)
    expect(parseDisplayCurrency({ currency: "USD", rate: 1 })).toEqual(USD_DISPLAY)
  })
  it("keeps a valid rate with its date and source", () => {
    const d = parseDisplayCurrency({ currency: "AED", rate: "3.6725", rate_date: "2026-12-23", source: "ExchangeRate-API" })
    expect(d).toMatchObject({ currency: "AED", factor: 3.6725, date: "2026-12-23", unavailable: null })
    expect(describeRate(d)).toBe("1 USD = 3.6725 AED")
  })
  it("marks a currency with no rate as unavailable and shows USD", () => {
    expect(parseDisplayCurrency({ currency: "PKR", rate: null })).toMatchObject({ currency: "USD", factor: 1, unavailable: "PKR" })
    expect(parseDisplayCurrency({ currency: "PKR", rate: -2 })).toMatchObject({ currency: "USD", unavailable: "PKR" })
  })
})

describe("money formatters with a display currency", () => {
  it("converts every figure at one rate", () => {
    const m = makeMoneyFormatters({ units: "full", currency: "AED", factor: 3.6725 })
    expect(m.fmtCurrency(1_000_000)).toBe("AED 3,672,500")
    expect(m.fmtCurrencyCompact(1_000_000)).toBe("AED 3.7M")
    expect(m.unitLabel).toBe("AED")
  })
  it("ignores a currency without a usable factor", () => {
    expect(normalizePrefs({ currency: "AED" })).toMatchObject({ currency: "USD", factor: 1 })
    expect(normalizePrefs({ currency: "AED", factor: 0 })).toMatchObject({ currency: "USD", factor: 1 })
    expect(makeMoneyFormatters({ units: "full" }).fmtCurrency(1234)).toBe("$1,234")
  })
})
