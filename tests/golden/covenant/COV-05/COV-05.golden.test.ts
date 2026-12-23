// COV-05 golden (static): the root LICENSE must be a proprietary notice, not the starter template's
// MIT licence; the starter's MIT notice is kept in THIRD_PARTY_NOTICES (MIT requires it for those parts).
// FAILS on main 99cd76d. Repository visibility (public) is checked by hand, not here.
import { describe, expect, it } from "vitest"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import expected from "./expected.json"

const ROOT = process.cwd() // vitest runs from the repo root
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8")

describe("COV-05 licence", () => {
  const lic = existsSync(path.join(ROOT, "LICENSE")) ? read("LICENSE") : ""
  for (const re of expected.rootLicenseMustNotMatch) it(`root LICENSE does not match /${re}/`, () => expect(lic).not.toMatch(new RegExp(re, "im")))
  for (const re of expected.rootLicenseMustMatch) it(`root LICENSE is a proprietary notice (/${re}/i)`, () => expect(lic).toMatch(new RegExp(re, "i")))
  it("starter MIT notice kept in THIRD_PARTY_NOTICES", () => {
    const f = readdirSync(ROOT).find((n) => /^THIRD_PARTY_NOTICES/i.test(n))
    expect(f, "THIRD_PARTY_NOTICES file").toBeDefined()
    for (const re of expected.thirdPartyNoticesMustMatch) expect(read(f!)).toMatch(new RegExp(re))
  })
  it("package.json stays private and does not declare an open-source licence", () => {
    const pkg = JSON.parse(read("package.json"))
    expect(pkg.private).toBe(true)
    if (pkg.license) expect(String(pkg.license)).toMatch(/UNLICENSED|SEE LICENSE IN/i)
  })
})
