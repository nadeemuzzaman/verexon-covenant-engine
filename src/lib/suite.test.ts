import { describe, expect, it } from "vitest"
import { buildSuiteNav, groupBySuite, safeProductUrl, workspaceHasApp, type SuiteProduct, workspaceToOpen, otherWorkspacesWithApp } from "./suite"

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
  it("keeps only the four product addresses (kit hosts.ts)", () => {
    expect(safeProductUrl("https://cfo.verexonconsultancy.com/x")).toBe("https://cfo.verexonconsultancy.com")
    expect(safeProductUrl("https://verexon-cfo-suite.vercel.app")).toBeNull()
    expect(safeProductUrl("https://anyone.vercel.app")).toBeNull()
    expect(safeProductUrl("https://other.verexonconsultancy.com")).toBeNull()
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
describe("workspaceToOpen (rehearsal finding: open a product in the workspace that holds it)", () => {
  const ws = (id: string, name: string, apps: string[], is_active: boolean, kind = "firm") => ({ id, kind, name, apps, is_active })
  it("needs no switch when an active workspace holds the product", () => {
    expect(workspaceToOpen([ws("a", "Own firm", ["pe_command_center"], true)], "pe_command_center")).toBeNull()
  })
  it("names the holding workspace when the active one lacks the product", () => {
    const rows = [ws("own", "Own firm", ["war_room"], true), ws("pay", "Paying Capital", ["pe_command_center", "war_room"], false)]
    expect(workspaceToOpen(rows, "pe_command_center")).toEqual({ id: "pay", name: "Paying Capital" })
  })
  it("returns null when no workspace holds the product, and ignores bad rows", () => {
    expect(workspaceToOpen([null, 3, { id: "x", apps: "pe_command_center" }], "pe_command_center")).toBeNull()
  })
  it("buildSuiteNav marks only products that need a switch", () => {
    const apps = [
      { key: "war_room", name: "M&A War Room", suite: "investor", base_url: "https://warroom.verexonconsultancy.com" },
      { key: "pe_command_center", name: "PE Command Center", suite: "investor", base_url: "https://pe.verexonconsultancy.com" },
      { key: "cfo_suite", name: "CFO Suite", suite: "founder", base_url: "https://cfo.verexonconsultancy.com" },
    ]
    const rows = [
      ws("c1", "Acme", ["cfo_suite"], true, "company"),
      ws("own", "Own firm", ["war_room"], true),
      ws("pay", "Paying Capital", ["pe_command_center"], false),
    ]
    const nav = buildSuiteNav(apps, rows, "cfo_suite", "company")
    expect(nav.products.find((p) => p.key === "pe_command_center")?.via).toEqual({ id: "pay", name: "Paying Capital" })
    expect(nav.products.find((p) => p.key === "war_room")?.via).toBeUndefined()
    expect(nav.products.find((p) => p.key === "cfo_suite")?.via).toBeUndefined()
  })
})

describe("otherWorkspacesWithApp (not-in-plan page switch)", () => {
  const ws = [
    { id: "a", name: "Zeta Co", kind: "company", is_active: true, apps: ["cfo_suite"] },
    { id: "b", name: "Beta Co", kind: "company", is_active: false, apps: ["cfo_suite", "covenant_engine"] },
    { id: "c", name: "Alpha Co", kind: "company", is_active: false, apps: ["covenant_engine"] },
    { id: "d", name: "Gamma Co", kind: "company", is_active: false, apps: ["cfo_suite"] },
    { id: "", name: "Broken", is_active: false, apps: ["covenant_engine"] },
  ]
  it("lists the other workspaces that hold the product, by name", () => {
    expect(otherWorkspacesWithApp(ws, "covenant_engine")).toEqual([{ id: "c", name: "Alpha Co" }, { id: "b", name: "Beta Co" }])
  })
  it("never lists the active workspace and copes with bad input", () => {
    expect(otherWorkspacesWithApp(ws, "cfo_suite").map((w) => w.id)).toEqual(["b", "d"])
    expect(otherWorkspacesWithApp(null, "covenant_engine")).toEqual([])
  })
})
