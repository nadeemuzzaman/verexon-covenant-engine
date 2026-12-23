import { describe, expect, it } from "vitest"
import { buildSuiteNav, safeProductUrl, workspaceHasApp } from "./suite"

const apps = [
  { key: "cfo_suite", name: "CFO Suite", base_url: "https://cfo.verexonconsultancy.com" },
  { key: "covenant_engine", name: "Covenant Engine", base_url: "https://covenant.verexonconsultancy.com" },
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
    expect(nav).toEqual({ products: [], companies: [] })
  })
  it("drops rows with unsafe addresses and handles bad input", () => {
    const bad = [...apps, { key: "x", name: "X", base_url: "http://evil.example" }]
    expect(buildSuiteNav(bad, null, "covenant_engine", "company").products).toHaveLength(2)
    expect(buildSuiteNav("nope", "nope", "covenant_engine", "company")).toEqual({ products: [], companies: [] })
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
