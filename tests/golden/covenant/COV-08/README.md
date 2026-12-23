# COV-08 (Medium): open redirect after sign-in (actions.ts safeNext and auth/callback/route.ts:10)

## Reproduction (no finance maths)
`new URL("/\\evil.example/login", "https://covenant.verexonconsultancy.com").href` is `https://evil.example/login`. The WHATWG URL parser treats "\" as "/" in special schemes and strips tab/newline, so "/\evil", "/\t/evil" and "/\/evil" all become protocol-relative. Both checks only test `startsWith("/") && !startsWith("//")`.

| Entry point | Input | Main today | Expected |
|---|---|---|---|
| Sign-in form hidden `next` (server action redirect, applied client-side with `new URL`) | `/\evil.example/login` | redirect to https://evil.example/login after a real sign-in | stays on https://covenant.verexonconsultancy.com (fallback /dashboard) |
| `/auth/callback?code=..&next=/%5Cevil.example/login` | decoded `/\evil.example/login` | `NextResponse.redirect(new URL(next, origin))` = https://evil.example/login | same-origin only |

## Basis
OWASP Unvalidated Redirects; the fix used in CFO Suite (resolve against the origin and compare) is the reference.

## Proposed fix
`const u = new URL(v, origin); if (u.origin !== origin || /[\\\t\n\r]/.test(v)) return "/dashboard"; return u.pathname + u.search + u.hash` in one shared helper used by both files; unit tests for the inputs above.
