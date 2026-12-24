import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

// Fails when a kit file was edited in this repo instead of in the canonical kit
// (verexon-cfo-suite/platform-kit, copied with platform-kit/sync.sh). Audit PLAT-16:
// re-hashing MANIFEST.json after an edit is not enough, because the manifest's own
// hash is pinned below per kit version by sync.sh. Changing a kit file therefore
// takes a change to this file too, which CODEOWNERS sends to the kit's owner.
const PINNED: Record<string, string> = {
  // sync.sh keeps this map; one line per released kit version.
  "1.10.0": "3cd8c5f336a0fb9fd7af333ff6bb676d54ecab199e77e59b90086674c2e48c99",
  "1.9.1": "aee168c80e9fe0c0f365e664fc700c78cd6513b169b65c9fbe174e847f0d6717",
  "1.9.0": "fb800507912945a13f9975f7c6b75c128152dcaef2ad1efe7e80ce91188776b8",
  "1.8.0": "8c90c1787aa4f5684e326ad2ca2d23b31ac1dc3c9e86112c0b5d75e60995a726",
  "1.7.0": "a97dab45c71d9f699f01a82b56f1ae8f6b4804978b9ca3e9b8b8a8d5884400bb",
}

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex")

describe("platform kit copy", () => {
  const dir = join(process.cwd(), "src", "platform-kit")
  const raw = readFileSync(join(dir, "MANIFEST.json"))
  const manifest = JSON.parse(raw.toString("utf8")) as { version: string; files: Record<string, string> }
  it(`manifest is the released one for kit ${manifest.version}`, () => {
    expect(PINNED[manifest.version], `kit ${manifest.version} is not a released version`).toBeDefined()
    expect(sha(raw)).toBe(PINNED[manifest.version])
  })
  for (const [file, hash] of Object.entries(manifest.files)) {
    it(`${file} matches kit ${manifest.version}`, () => {
      expect(sha(readFileSync(join(dir, file)))).toBe(hash)
    })
  }
})
