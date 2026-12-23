import { describe, expect, it } from "vitest"
import { decideEntitlement, entitlementLookup, statusPage } from "@/lib/entitlement"

const WS = [
  { id: "a", apps: ["covenant_engine", "cfo_suite"] },
  { id: "b", apps: ["cfo_suite"] },
]

describe("entitlementLookup", () => {
  it("answers true or false from the company's own row", () => {
    expect(entitlementLookup(WS, "a", "covenant_engine")).toBe(true)
    expect(entitlementLookup(WS, "b", "covenant_engine")).toBe(false)
  })
  it("is false for an empty list (the platform answered: no companies with the product)", () => {
    expect(entitlementLookup([], "a", "covenant_engine")).toBe(false)
  })
  it("is null when the platform could not be read", () => {
    expect(entitlementLookup(null, "a", "covenant_engine")).toBeNull()
    expect(entitlementLookup(undefined, "a", "covenant_engine")).toBeNull()
    expect(entitlementLookup({ error: "x" }, "a", "covenant_engine")).toBeNull()
  })
})

describe("decideEntitlement", () => {
  it("obeys a successful lookup in both modes", () => {
    for (const mode of ["open", "closed"] as const) {
      expect(decideEntitlement(true, mode)).toMatchObject({ entitled: true, planUnknown: false, answer: { kind: "entitled" } })
      expect(decideEntitlement(false, mode)).toMatchObject({ entitled: false, planUnknown: false, answer: { kind: "not_entitled" } })
    }
  })
  it("lets the user in on an unknown answer in open mode (today's behaviour)", () => {
    expect(decideEntitlement(null, "open")).toEqual({ entitled: true, planUnknown: false, answer: { kind: "unknown", letIn: true } })
  })
  it("holds the user on an unknown answer in closed mode, without calling it not in plan", () => {
    expect(decideEntitlement(null, "closed")).toEqual({ entitled: false, planUnknown: true, answer: { kind: "unknown", letIn: false } })
  })
  it("defaults to open when PLATFORM_ENTITLEMENT_MODE is unset", () => {
    const saved = process.env.PLATFORM_ENTITLEMENT_MODE
    delete process.env.PLATFORM_ENTITLEMENT_MODE
    try {
      expect(decideEntitlement(null).entitled).toBe(true)
    } finally {
      if (saved !== undefined) process.env.PLATFORM_ENTITLEMENT_MODE = saved
    }
  })
})

describe("statusPage", () => {
  const active = { status: "active" as const, entitled: true, planUnknown: false }
  it("sends an active, entitled user on to the product", () => {
    expect(statusPage(active)).toBeNull()
  })
  it("shows not in plan only when the platform said so", () => {
    expect(statusPage({ ...active, entitled: false })).toBe("not_in_plan")
  })
  it("shows the try-again page when the plan could not be confirmed (closed mode)", () => {
    expect(statusPage({ ...active, entitled: false, planUnknown: true })).toBe("plan_unknown")
  })
  it("puts paused and pending accounts first, whatever the plan", () => {
    expect(statusPage({ status: "suspended", entitled: false, planUnknown: true })).toBe("suspended")
    expect(statusPage({ status: "pending", entitled: true, planUnknown: false })).toBe("pending")
    expect(statusPage({ status: "pending", entitled: false, planUnknown: true })).toBe("pending")
  })
})
