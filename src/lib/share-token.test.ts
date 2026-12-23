import { describe, expect, it } from "vitest"
import { hashShareToken, isShareToken, newShareToken } from "./share-token"

describe("share tokens", () => {
  it("makes 43-character base64url tokens that differ every time", () => {
    const a = newShareToken(), b = newShareToken()
    expect(isShareToken(a)).toBe(true)
    expect(a).not.toBe(b)
  })
  it("hashes to 64 hex characters, the same for the same token", () => {
    const t = newShareToken()
    expect(hashShareToken(t)).toMatch(/^[0-9a-f]{64}$/)
    expect(hashShareToken(t)).toBe(hashShareToken(t))
  })
  it("rejects malformed tokens", () => {
    expect(isShareToken("short")).toBe(false)
    expect(isShareToken("a".repeat(42) + "=")).toBe(false)
    expect(isShareToken("../" + "a".repeat(40))).toBe(false)
  })
})
