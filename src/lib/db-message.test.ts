import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/supabase/auth", () => ({ createSupabaseServerClient: vi.fn() }))
vi.mock("@/lib/workspace", () => ({ getActiveContext: vi.fn() }))

const { dbMessage } = await import("@/lib/actions-util")

describe("dbMessage", () => {
  it("shows the database's own record-guard message raised with 23503", () => {
    const m = 'Sample facility "Loan" has a certificate that was sent to a lender, which is part of the lender\'s record, so it can\'t be deleted.'
    expect(dbMessage({ code: "23503", message: m })).toBe(m)
  })
  it("keeps the plain wording for a foreign key violation", () => {
    expect(dbMessage({ code: "23503", message: 'insert or update on table "x" violates foreign key constraint "y"' })).toMatch(/no longer exists/)
  })
  it("passes a permission message through, but not a row-level security one", () => {
    expect(dbMessage({ code: "42501", message: "Only the workspace owner or an admin can delete it." })).toMatch(/owner or an admin/)
    expect(dbMessage({ code: "42501", message: "new row violates row-level security policy" })).toMatch(/permission/)
  })
})
