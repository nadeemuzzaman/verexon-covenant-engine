import { describe, expect, it } from "vitest"
import { conversionIssue, parseBooksCurrency, rateText, toUsd } from "./cfo-currency"

describe("CFO Suite books currency", () => {
  it("passes US dollar books through unchanged", () => {
    const b = parseBooksCurrency({ currency: "USD", rate: 1 })
    expect(b).toMatchObject({ ok: true, currency: "USD", rate: 1 })
    if (!b.ok) throw new Error()
    expect(toUsd({ cash: 100 }, b)).toEqual({ cash: 100 })
    expect(conversionIssue(b)).toBeNull()
  })
  it("treats no workspace answer as USD", () => {
    expect(parseBooksCurrency(null)).toMatchObject({ ok: true, currency: "USD" })
  })
  it("converts PKR books to USD at the recorded rate", () => {
    const b = parseBooksCurrency({ currency: "PKR", rate: 280.5, rate_date: "2026-12-23", source: "ExchangeRate-API (open.er-api.com)" })
    if (!b.ok) throw new Error("expected ok")
    expect(toUsd({ revenue: 2_805_000, cash: null, ebitda: -561 }, b)).toEqual({ revenue: 10_000, cash: null, ebitda: -2 })
    expect(rateText(b)).toBe("1 USD = 280.50 PKR, rate of 23 Dec 2026, ExchangeRate-API (open.er-api.com)")
    expect(conversionIssue(b)).toMatchObject({ code: "cfo_currency_converted", severity: "warning" })
  })
  it("refuses when there is no rate for the books currency", () => {
    expect(parseBooksCurrency({ currency: "AED", rate: null })).toMatchObject({ ok: false })
    expect(parseBooksCurrency({ currency: "AED", rate: 0 })).toMatchObject({ ok: false })
    expect(parseBooksCurrency({ currency: "x" })).toMatchObject({ ok: false })
  })
})
