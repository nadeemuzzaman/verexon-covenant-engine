import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

// Fails when a kit file was edited in this repo instead of in the canonical kit
// (verexon-cfo-suite/platform-kit, copied with platform-kit/sync.sh).
describe("platform kit copy", () => {
  const dir = join(process.cwd(), "src", "platform-kit")
  const manifest = JSON.parse(readFileSync(join(dir, "MANIFEST.json"), "utf8")) as { version: string; files: Record<string, string> }
  for (const [file, hash] of Object.entries(manifest.files)) {
    it(`${file} matches kit ${manifest.version}`, () => {
      expect(createHash("sha256").update(readFileSync(join(dir, file))).digest("hex")).toBe(hash)
    })
  }
})
