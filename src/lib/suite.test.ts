import { describe, expect, it } from "vitest"
import { buildSuiteNav, groupBySuite, safeProductUrl, workspaceHasApp, type SuiteProduct } from "./suite"

const apps = [
  { key: "cfo_suite", name: "CFO Suite", suite: "founder", base_url: "https://cfo.verexonconsultancy.com" },
  { key: "covenant_engine", name: "Covenant Engine", suite: "both", base_url: "https://covenant.verexonconsultancy.com" },
]
const ws = [
  { id: "a", kind: "company", name: "Alpha", apps: ["cfo_suite", "covenant_engine"], is_active: true },
  { id: "b", kind: "company", name: "Beta", apps: ["covenant_engine"], is_active: false },
  { id: "c", kind: "company", name: "Gamma", apps: ["cfo_suite"], is_active: false },
  { id: "f", kind: "firm", name: "Firm", apps: ["war_room"], is_active: false },
]

describe("buildSuiteNav", () => {
  it("lists products and the companies that have this product", () => {
    const nav = buildSuiteNav(apps, ws, "covenant_engine", "company")
    expect(nav.products.map((p) => [p.key, p.current])).toEqual([["cfo_suite", false], ["covenant_engine", true]])
    expect(nav.companies.map((c) => c.id)).toEqual(["a", "b"])
  })
  it("shows nothing to a single-product, single-company user", () => {
    const nav = buildSuiteNav([apps[1]], [ws[1]], "covenant_engine", "company")
    expect(nav).toEqual({ products: [], groups: [], companies: [] })
  })
  it("drops rows with unsafe addresses and handles bad input", () => {
    const bad = [...apps, { key: "x", name: "X", base_url: "http://evil.example" }]
    expect(buildSuiteNav(bad, null, "covenant_engine", "company").products).toHaveLength(2)
    expect(buildSuiteNav("nope", "nope", "covenant_engine", "company")).toEqual({ products: [], groups: [], companies: [] })
  })
})

describe("safeProductUrl", () => {
  it("keeps only https Verexon or Vercel origins", () => {
    expect(safeProductUrl("https://cfo.verexonconsultancy.com/x")).toBe("https://cfo.verexonconsultancy.com")
    expect(safeProductUrl("https://verexon-cfo-suite.vercel.app")).toBe("https://verexon-cfo-suite.vercel.app")
    expect(safeProductUrl("https://verexonconsultancy.com.evil.io")).toBeNull()
    expect(safeProductUrl("javascript:alert(1)")).toBeNull()
  })
})

describe("workspaceHasApp", () => {
  it("checks the company being worked in", () => {
    expect(workspaceHasApp(ws, "a", "covenant_engine")).toBe(true)
    expect(workspaceHasApp(ws, "c", "covenant_engine")).toBe(false)
  })
  it("falls back to any company when the row is missing, and fails open on errors", () => {
    expect(workspaceHasApp(ws, "zzz", "covenant_engine")).toBe(true)
    expect(workspaceHasApp([ws[2]], "zzz", "covenant_engine")).toBe(false)
    expect(workspaceHasApp(null, "a", "covenant_engine")).toBe(true)
  })
})

const p = (key: string, suite: string, current = false): SuiteProduct => ({ key, name: key, url: "https://x.verexonconsultancy.com", current, suite })
const shape = (products: SuiteProduct[]) => groupBySuite(products).map((g) => [g.key, g.products.map((x) => x.key)])

describe("groupBySuite", () => {
  it("puts founder products and Covenant under the Founder suite", () => {
    expect(shape([p("cfo_suite", "founder", true), p("covenant_engine", "both")])).toEqual([["founder", ["cfo_suite", "covenant_engine"]]])
  })
  it("puts Covenant under the Investor suite for an investor-only user", () => {
    expect(shape([p("covenant_engine", "both", true), p("war_room", "investor")])).toEqual([["investor", ["covenant_engine", "war_room"]]])
  })
  it("shows Covenant under both suites when the user has both kinds", () => {
    expect(shape([p("cfo_suite", "founder"), p("covenant_engine", "both", true), p("war_room", "investor")])).toEqual([
      ["founder", ["cfo_suite", "covenant_engine"]],
      ["investor", ["covenant_engine", "war_room"]],
    ])
  })
  it("keeps products with an unknown suite visible and returns nothing for no products", () => {
    expect(shape([p("x", "", true), p("war_room", "investor")])).toEqual([["founder", ["x"]], ["investor", ["war_room"]]])
    expect(groupBySuite([])).toEqual([])
  })
  it("is filled in by buildSuiteNav", () => {
    expect(buildSuiteNav(apps, ws, "covenant_engine", "company").groups.map((g) => g.label)).toEqual(["Founder suite"])
  })
})
