/**
 * Emailed sign-in links (audit SEC-01, kit 1.9.0). Opening a token_hash link must not sign
 * the browser in by itself: anyone could send a victim their own link and the victim's
 * browser would quietly join the sender's account across every product (shared cookie),
 * and mail scanners that pre-open links would burn them. So GET shows a small page with a
 * Continue button, and only a POST from the product's own address exchanges the token.
 */
import { ownOriginOf, type ProductKey } from "./hosts"

export const EMAIL_LINK_TYPES = ["signup", "invite", "magiclink", "recovery", "email_change", "email"] as const
export type EmailLinkType = (typeof EMAIL_LINK_TYPES)[number]

/** The token and type from a link or the Continue form, or null when either is missing or malformed. */
export function readEmailLink(params: URLSearchParams): { tokenHash: string; type: EmailLinkType } | null {
  const tokenHash = params.get("token_hash") ?? ""
  const type = params.get("type") ?? ""
  if (!/^[A-Za-z0-9_-]{8,512}$/.test(tokenHash)) return null
  if (!(EMAIL_LINK_TYPES as readonly string[]).includes(type)) return null
  return { tokenHash, type: type as EmailLinkType }
}

/** True only for a request whose Origin header is exactly this origin. Kept for older callers; use postOrigin. */
export function sameOriginPost(headers: Headers, origin: string): boolean {
  const o = headers.get("origin")
  return !!o && o === origin
}

/**
 * Kit 1.10.0: the origin a Continue-page POST came from, only when it is one of this product's own
 * addresses (hosts.ts PRODUCT_ADDRESSES), or a local address outside production; otherwise null.
 * Routes redirect to this origin afterwards, so neither the check nor the redirect depends on the
 * host name the server reports for itself (War Room's finding, 24 Dec).
 */
export function postOrigin(headers: Headers, product: ProductKey, production: boolean = process.env.NODE_ENV === "production"): string | null {
  const o = headers.get("origin")
  if (!o || o === "null") return null
  return ownOriginOf(o, product, { production })
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string)

const LABEL: Record<EmailLinkType, string> = {
  signup: "Confirm your email",
  invite: "Accept your invitation",
  magiclink: "Sign in",
  recovery: "Reset your password",
  email_change: "Confirm your new email",
  email: "Confirm your email",
}

/**
 * Headers for the Continue page. The referrer policy must not be "no-referrer": under it the
 * browser sends "Origin: null" on the form's POST and sameOriginPost refuses every real link
 * (found by the PE thread, 24 Dec). "same-origin" keeps the token out of other sites' logs.
 */
export const CONFIRM_PAGE_HEADERS: Readonly<Record<string, string>> = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "same-origin",
}

/** A self-contained page (no script) whose button posts the link back to the product. */
export function confirmPageHtml(opts: { productName: string; tokenHash: string; type: EmailLinkType; action: string }): string {
  const title = `${LABEL[opts.type]} | ${opts.productName}`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0f17;color:#e7eaf0;font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{width:min(380px,90vw);padding:32px;border:1px solid #232a36;border-radius:10px;background:#111723}
h1{margin:0 0 8px;font-size:20px;font-weight:600}p{margin:0 0 20px;color:#a9b1bf}
button{width:100%;padding:11px 16px;border:0;border-radius:999px;background:#c9a24d;color:#0b0f17;font-weight:600;font-size:15px;cursor:pointer}
button:focus-visible{outline:2px solid #e7eaf0;outline-offset:2px}</style></head>
<body><main><h1>${esc(LABEL[opts.type])}</h1><p>${esc(opts.productName)}: press Continue to finish. This step keeps the link from working for anyone but you.</p>
<form method="post" action="${esc(opts.action)}"><input type="hidden" name="token_hash" value="${esc(opts.tokenHash)}">
<input type="hidden" name="type" value="${esc(opts.type)}"><button type="submit">Continue</button></form></main></body></html>`
}
