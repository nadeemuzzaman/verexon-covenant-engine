import { describe, expect, it } from "vitest"
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

// Guards on what definer functions hand to people outside the workspace
// (column leak audit, 23 Dec 2026). Reads the migrations in order and checks
// the latest definition of each function.
const dir = path.resolve(__dirname, "../../supabase/migrations")
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()

function latestBody(fn: string): string {
  let body = ""
  for (const f of files) {
    const sql = readFileSync(path.join(dir, f), "utf8")
    const re = new RegExp(`create or replace function (?:public|cov)\\.${fn}\\(([\\s\\S]*?)\\n\\$(?:function)?\\$;`, "gi")
    for (const m of sql.matchAll(re)) body = m[0]
  }
  return body
}

describe("lender-facing functions", () => {
  it("the lender's certificate trail carries only status changes, never the raw change detail", () => {
    const body = latestBody("cov_lender_certificate")
    expect(body).not.toBe("")
    expect(body).not.toMatch(/'detail',\s*l\.detail\s*\)/)
    expect(body).toMatch(/'status', case when l\.detail \? 'status'/)
    expect(body).toMatch(/'lender_status', case when l\.detail \? 'lender_status'/)
  })
})
