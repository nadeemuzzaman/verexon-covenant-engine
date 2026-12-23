/**
 * Verexon product addresses, in one place (kit 1.8.0). Redirects and form posts go
 * only to PRODUCT_ORIGINS; links on a Vercel address may also use the products' own
 * Vercel addresses in FALLBACK_ORIGINS. When the products move to new addresses,
 * change this file, sync the kit, and update platform.apps (base_url, fallback_url).
 * Internal Audit joins the list when it gets its address.
 */
export const PRODUCT_ORIGINS = [
  "https://cfo.verexonconsultancy.com",
  "https://covenant.verexonconsultancy.com",
  "https://warroom.verexonconsultancy.com",
  "https://pe.verexonconsultancy.com",
] as const

export const FALLBACK_ORIGINS = [
  "https://verexon-cfo-suite.vercel.app",
  "https://verexon-covenant-engine.vercel.app",
  "https://verexon-war-room.vercel.app",
] as const

function originOf(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  try {
    const u = new URL(raw)
    return u.protocol === "https:" && !u.username && !u.password ? u.origin : null
  } catch {
    return null
  }
}

/** The origin of a product address, only when it is one of the products' own addresses. */
export function productOriginOf(raw: unknown): string | null {
  const o = originOf(raw)
  return o && (PRODUCT_ORIGINS as readonly string[]).includes(o) ? o : null
}

/** Like productOriginOf, also accepting the products' own Vercel addresses (links only). */
export function knownOriginOf(raw: unknown): string | null {
  const o = originOf(raw)
  return o && ((PRODUCT_ORIGINS as readonly string[]).includes(o) || (FALLBACK_ORIGINS as readonly string[]).includes(o)) ? o : null
}
