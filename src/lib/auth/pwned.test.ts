import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import { isPwnedPassword, rangeContains } from "@/lib/auth/pwned"

const suffixOf = (p: string) => createHash("sha1").update(p).digest("hex").toUpperCase().slice(5)
const respond = (body: string, ok = true) => (async () => ({ ok, text: async () => body })) as unknown as typeof fetch

describe("leaked-password check", () => {
  it("finds a listed suffix and ignores padding rows", () => {
    expect(rangeContains("ABC:3\r\nDEF:0", "ABC")).toBe(true)
    expect(rangeContains("ABC:3\r\nDEF:0", "DEF")).toBe(false)
  })
  it("flags a breached password and passes a clean one", async () => {
    const pw = "correct horse battery"
    expect(await isPwnedPassword(pw, respond(`${suffixOf(pw)}:12`))).toBe(true)
    expect(await isPwnedPassword(pw, respond("0000000000000000000000000000000000A:5"))).toBe(false)
  })
  it("lets the user through when the service is down", async () => {
    expect(await isPwnedPassword("x", respond("", false))).toBeNull()
    const failing = (async () => { throw new Error("offline") }) as unknown as typeof fetch
    expect(await isPwnedPassword("x", failing)).toBeNull()
  })
})
