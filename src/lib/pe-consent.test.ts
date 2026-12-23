import { describe, expect, it } from "vitest"
import { createHash } from "node:crypto"
import { hashPeCode, isMissingFunction, normalisePeCode } from "./pe-consent"

describe("PE link codes", () => {
  it("normalises the ways a person types a code", () => {
    expect(normalisePeCode("PE-ABCD-EFGH-JKMN-PQRS")).toBe("PE-ABCD-EFGH-JKMN-PQRS")
    expect(normalisePeCode(" pe abcd efgh jkmn pqrs ")).toBe("PE-ABCD-EFGH-JKMN-PQRS")
    expect(normalisePeCode("abcdefghjkmnpqrs")).toBe("PE-ABCD-EFGH-JKMN-PQRS")
  })
  it("refuses what can't be a code", () => {
    expect(normalisePeCode("PE-ABCD-EFGH-JKMN")).toBeNull()
    expect(normalisePeCode("PE-ABCD-EFGH-JKMN-PQR0")).toBeNull() // 0 is not in the alphabet
    expect(normalisePeCode("PE-ABCD-EFGH-JKMN-PQRSX")).toBeNull()
    expect(normalisePeCode("")).toBeNull()
  })
  it("hashes the issued form exactly as PE Command Center does", () => {
    const code = "PE-ABCD-EFGH-JKMN-PQRS"
    expect(hashPeCode(code)).toBe(createHash("sha256").update(code, "utf8").digest("hex"))
    expect(hashPeCode(normalisePeCode("pe abcd efgh jkmn pqrs")!)).toBe(hashPeCode(code))
  })
  it("recognises a database that isn't updated yet", () => {
    expect(isMissingFunction({ code: "PGRST202", message: "Could not find the function cov.cov_pe_links" })).toBe(true)
    expect(isMissingFunction({ code: "42P01", message: 'relation "public.pe_links" does not exist' })).toBe(true)
    expect(isMissingFunction({ code: "42501", message: "Only an owner or admin" })).toBe(false)
    expect(isMissingFunction(null)).toBe(false)
  })
})
