import { describe, expect, it } from "vitest"
import { plansInclude } from "@/lib/workspace"

describe("plansInclude", () => {
  it("is true when the plan lists the product", () => {
    expect(plansInclude([{ key: "cfo_suite" }, { key: "covenant_engine" }], "covenant_engine")).toBe(true)
  })
  it("is false when the plan does not list the product", () => {
    expect(plansInclude([{ key: "cfo_suite" }], "covenant_engine")).toBe(false)
    expect(plansInclude([], "covenant_engine")).toBe(false)
  })
  it("fails open when the answer is not a list", () => {
    expect(plansInclude(null, "covenant_engine")).toBe(true)
  })
})
