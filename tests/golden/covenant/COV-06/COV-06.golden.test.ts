// COV-06 golden (static): Next.js must be at or above the release that fixes the published
// critical/high advisories (16.4.1), in package.json and in the installed lockfile resolution;
// Dependabot must be configured. FAILS on main 99cd76d (next 16.2.3).
import { describe, expect, it } from "vitest"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import expected from "./expected.json"

const ROOT = process.cwd()
const ver = (s: string) => (s.match(/(\d+)\.(\d+)\.(\d+)/) ?? []).slice(1).map(Number)
const gte = (a: string, b: string) => {
  const [x, y] = [ver(a), ver(b)]
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  return true
}

describe("COV-06 dependencies", () => {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"))
  for (const name of expected.packages) {
    it(`${name} in package.json >= ${expected.minNext}`, () => {
      const spec = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name]
      expect(spec, `${name} declared`).toBeDefined()
      expect(gte(spec, expected.minNext), `${name} ${spec}`).toBe(true)
    })
  }
  it(`lockfile resolves next >= ${expected.minNext}`, () => {
    const lock = readFileSync(path.join(ROOT, "pnpm-lock.yaml"), "utf8")
    const found = [...lock.matchAll(/^\s{2}next@(\d+\.\d+\.\d+)/gm)].map((m) => m[1])
    expect(found.length, "next entry in pnpm-lock.yaml").toBeGreaterThan(0)
    for (const v of found) expect(gte(v, expected.minNext), `lockfile next@${v}`).toBe(true)
  })
  it("Dependabot is configured", () => expect(existsSync(path.join(ROOT, expected.dependabotFile))).toBe(true))
})
