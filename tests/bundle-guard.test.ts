// Anti-cloning proof (audit CFO-06; anti-cloning-plan.md). The covenant
// engines start with `import "server-only"`, so `next build` already fails if
// a browser component imports one. This is the second check, run after a
// build: no long string literal of a server-only module may appear in the
// browser chunks (.next/static/chunks). Run `pnpm build && pnpm test:bundle`.
// Without build output the check is skipped with a message.

import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = path.resolve(__dirname, "..")
const CHUNKS = path.join(ROOT, ".next", "static", "chunks")

/** Engine modules that must stay on the server. */
const SERVER_ONLY_ENGINES: string[] = [
  "src/lib/covenants/metrics.ts",
  "src/lib/covenants/engine.ts",
  "src/lib/covenants/obligations.ts",
  "src/lib/covenants/ebitda.ts",
  "src/lib/covenants/periods.ts",
  "src/lib/covenants/watchlist.ts",
  "src/lib/covenants/pik.ts",
  "src/lib/covenants/deadlines.ts",
  "src/lib/covenants/forecast.ts",
  "src/lib/covenants/maturity.ts",
  "src/lib/covenants/data-quality.ts",
  "src/lib/covenants/parse.ts",
  "src/lib/covenants/source-rows.ts",
  "src/lib/covenants/evidence.ts",
  "src/lib/covenants/template.ts",
  "src/lib/covenants/cfo-currency.ts",
]

/** Text an engine quotes from the screen (a message naming a checkbox), so it is in the browser by design. */
const SHARED_UI_TEXT = new Set(["Replace existing periods with the same dates"])

const SERVER_ONLY_RE = /^\s*import\s+["']server-only["']/m

function walk(dir: string, pick: (p: string) => boolean, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, pick, out)
    else if (pick(p)) out.push(p)
  }
  return out
}

/** Every source module marked server-only (tests excluded). */
function serverOnlyModules(): string[] {
  return walk(path.join(ROOT, "src"), (p) => /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p))
    .filter((p) => SERVER_ONLY_RE.test(fs.readFileSync(p, "utf8")))
    .map((p) => path.relative(ROOT, p).split(path.sep).join("/"))
    .sort()
}

/**
 * Long string literals of `source`: the platform kit's leakedStrings rule, plus
 * the fixed text between the ${...} parts of template literals (messages that
 * build a sentence around a figure), which a minifier keeps verbatim.
 */
function longLiterals(source: string, minLength = 24): string[] {
  const found = new Set<string>()
  const re = /"([^"\\\n]+)"|'([^'\\\n]+)'|`([^`\\$\n]+)`/g
  for (const m of source.matchAll(re)) {
    const s = m[1] ?? m[2] ?? m[3] ?? ""
    if (s.length >= minLength) found.add(s)
  }
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")
  for (const m of code.matchAll(/`([^`]*\$\{[^`]*)`/g)) {
    for (const part of m[1].split(/\$\{[^{}]*\}/)) {
      if (part.length >= minLength && !/[\\{}`]/.test(part)) found.add(part)
    }
  }
  return [...found]
}

describe("server-only engines", () => {
  it("every listed engine module starts with import \"server-only\"", () => {
    const marked = new Set(serverOnlyModules())
    expect(SERVER_ONLY_ENGINES.filter((m) => !marked.has(m))).toEqual([])
  })
})

const built = fs.existsSync(CHUNKS)
if (!built) console.warn("bundle-guard: no build output in .next/static/chunks, so the browser-bundle check is skipped. Run `pnpm build` first, then `pnpm test:bundle`.")

describe.skipIf(!built)("browser bundle (after next build)", () => {
  const browserCode = built ? walk(CHUNKS, (p) => p.endsWith(".js")).map((p) => fs.readFileSync(p, "utf8")).join("\n") : ""
  for (const mod of serverOnlyModules()) {
    it(`no literal of ${mod} is in the browser chunks`, () => {
      const leaked = longLiterals(fs.readFileSync(path.join(ROOT, mod), "utf8")).filter((s) => !SHARED_UI_TEXT.has(s) && browserCode.includes(s))
      expect(leaked, `${mod} leaked into the browser build; if the build is stale, run pnpm build again`).toEqual([])
    })
  }
  // production-tools-spec.md rule 7: secret setting names never reach the browser.
  it("no secret setting name is in the browser chunks", () => {
    const names = ["SUPABASE_SERVICE_ROLE_KEY", "COV_RATE_LIMIT_SECRET", "SIGNUP_GUARD_SECRET", "UPSTASH_REDIS_REST_TOKEN", "UPSTASH_REDIS_REST_URL", "RESEND_API_KEY", "OBSERVABILITY_HMAC_SECRET", "SENTRY_AUTH_TOKEN", "LANGFUSE_SECRET_KEY", "TURNSTILE_SECRET_KEY"]
    expect(names.filter((n) => browserCode.includes(n))).toEqual([])
  })
})
