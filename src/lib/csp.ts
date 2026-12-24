// Content-Security-Policy with a fresh nonce per request (product-principles.md,
// security headers). Scripts run only when they carry the nonce; Next.js adds
// it to its own scripts when it sees this header on the request, and the root
// layout passes it to the two inline scripts we own (appearance boot and the
// theme script). 'strict-dynamic' lets those trusted scripts load the app's
// chunks. Styles keep 'unsafe-inline': charts and the UI library set inline
// styles, and styles cannot run code.

import { PRODUCT_ORIGINS } from "@/platform-kit/hosts"
export function makeNonce(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  let s = ""
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

export function contentSecurityPolicy(nonce: string, dev = process.env.NODE_ENV !== "production"): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
    "frame-src https://challenges.cloudflare.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    `form-action 'self' ${PRODUCT_ORIGINS.join(" ")}`,
    "object-src 'none'",
    "upgrade-insecure-requests",
  ].join("; ")
}
