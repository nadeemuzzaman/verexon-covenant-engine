import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import path from "node:path"

// COV-06: CI fails on known high or critical advisories in production
// dependencies, and runs the anti-cloning bundle guard after the build.
const ci = readFileSync(path.resolve(__dirname, "../../.github/workflows/ci.yml"), "utf8")

describe("CI workflow", () => {
  it("audits production dependencies at high severity", () => {
    expect(ci).toMatch(/run: pnpm audit --prod --audit-level=high/)
  })
  it("runs the bundle guard after the build", () => {
    expect(ci.indexOf("run: pnpm test:bundle")).toBeGreaterThan(ci.indexOf("run: pnpm build"))
  })
})
