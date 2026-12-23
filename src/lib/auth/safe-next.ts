// Where to send someone after sign-in or after an email link (audit PLAT-04).
// Only a same-site path is accepted: one "/" followed by anything but another
// "/" or a "\". Browsers and the WHATWG URL parser treat "\" like "/", so
// "/\evil.example" would otherwise leave the site. Encoded and control-character
// variants are refused too. Anything else falls back to `fallback`.

const BASE = "https://same-site.invalid"

function unsafe(v: string): boolean {
  // Control characters (tabs and newlines are stripped by URL parsers) and backslashes.
  return /[\u0000-\u001f\u007f\\]/.test(v) || !/^\/(?![/\\])/.test(v)
}

export function safeRedirectPath(raw: unknown, fallback = "/"): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2048) return fallback
  if (unsafe(raw)) return fallback
  // Decode up to three layers of percent-encoding and check each one, so
  // "/%5Cevil.example" or "/%2F%2Fevil.example" can't slip through a later decode.
  let decoded = raw
  for (let i = 0; i < 3; i++) {
    let next: string
    try {
      next = decodeURIComponent(decoded)
    } catch {
      return fallback
    }
    if (unsafe(next)) return fallback
    if (next === decoded) break
    decoded = next
  }
  let url: URL
  try {
    url = new URL(raw, BASE)
  } catch {
    return fallback
  }
  if (url.origin !== BASE) return fallback
  const path = `${url.pathname}${url.search}${url.hash}`
  return unsafe(path) ? fallback : path
}
