import { describe, expect, it } from "vitest"
import { safeRedirectPath } from "./safe-next"

describe("safeRedirectPath (PLAT-04 open redirect)", () => {
  it("keeps ordinary same-site paths, with query and hash", () => {
    expect(safeRedirectPath("/dashboard")).toBe("/dashboard")
    expect(safeRedirectPath("/update-password")).toBe("/update-password")
    expect(safeRedirectPath("/facilities/abc?tab=tests#q3")).toBe("/facilities/abc?tab=tests#q3")
    expect(safeRedirectPath("/financials?borrower=1&x=%2F")).toBe("/financials?borrower=1&x=%2F")
  })

  const nasty = [
    "//evil.example",
    "//evil.example/login",
    "/\\evil.example",
    "/\\evil.example/login",
    "\\\\evil.example",
    "\\/evil.example",
    "/%5Cevil.example",
    "/%5cevil.example",
    "/%2F%2Fevil.example",
    "/%2f/evil.example",
    "/%252F%252Fevil.example",
    "/%255Cevil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "/\r\n/evil.example",
    "/ /evil.example".replace(" ", "\u0000"),
    "https://evil.example",
    "http:/evil.example",
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "evil.example",
    "dashboard",
    " /dashboard",
    "/%E0%A4%A",
    "",
    "/".padEnd(3000, "a"),
  ]
  for (const v of nasty) {
    it(`refuses ${JSON.stringify(v).slice(0, 60)}`, () => {
      expect(safeRedirectPath(v)).toBe("/")
      // And whatever it returns stays on the site.
      expect(new URL(safeRedirectPath(v), "https://covenant.example.com").origin).toBe("https://covenant.example.com")
    })
  }

  it("refuses non-strings and uses the given fallback", () => {
    expect(safeRedirectPath(null)).toBe("/")
    expect(safeRedirectPath(undefined, "/dashboard")).toBe("/dashboard")
    expect(safeRedirectPath(["/x"])).toBe("/")
    expect(safeRedirectPath("//evil.example", "/dashboard")).toBe("/dashboard")
  })

  it("normalises dot segments without leaving the site", () => {
    expect(safeRedirectPath("/a/../../b")).toBe("/b")
    expect(new URL(safeRedirectPath("/..//evil.example"), "https://covenant.example.com").origin).toBe("https://covenant.example.com")
  })
})
