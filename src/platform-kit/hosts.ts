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

/**
 * Each product's own addresses (kit 1.10.0): its main address and, where it has one, its own
 * Vercel address. Used where a request must come from the product itself, for example the
 * Continue page's form post (audit SEC-01), so the check does not depend on the host name the
 * server reports for itself behind Vercel's proxy. PE Command Center's Vercel address is the
 * default for its project (verexon-pe-command-center-app); confirm on its first deploy.
 */
export const PRODUCT_ADDRESSES = {
  cfo_suite: ["https://cfo.verexonconsultancy.com", "https://verexon-cfo-suite.vercel.app"],
  covenant_engine: ["https://covenant.verexonconsultancy.com", "https://verexon-covenant-engine.vercel.app"],
  war_room: ["https://warroom.verexonconsultancy.com", "https://verexon-war-room.vercel.app"],
  pe_command_center: ["https://pe.verexonconsultancy.com", "https://verexon-pe-command-center-app.vercel.app"],
} as const satisfies Record<string, readonly string[]>

export type ProductKey = keyof typeof PRODUCT_ADDRESSES

/**
 * The product's own origin that this raw value names, or null. Outside production a local
 * address (http://localhost or 127.0.0.1 on any port) also counts, for development and tests.
 */
export function ownOriginOf(raw: unknown, product: ProductKey, opts: { production: boolean }): string | null {
  if (typeof raw !== "string" || !raw) return null
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  if (u.username || u.password) return null
  if (!opts.production && u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1")) return u.origin
  return u.protocol === "https:" && (PRODUCT_ADDRESSES[product] as readonly string[]).includes(u.origin) ? u.origin : null
}
