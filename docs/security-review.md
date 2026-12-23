# Covenant Engine security review

Checklist: product-principles.md, "Security against AI-assisted attackers" and "Defensibility against cloning". Latest pass: 19 Dec 2026, after the move to schema `cov` (cov_0004).

| Check | Result |
|---|---|
| Row-level security on every table | Pass: all 14 tables in `cov` have RLS; policies keyed on `cov_current_client()` |
| No table access for anon | Pass: anon has no grants on any `cov` table or on the `cov_backup` copies |
| Functions anon can call | Pass: only `cov_public_branding()` (product name for the sign-in page) |
| Definer functions pin their search path | Pass: every SECURITY DEFINER function sets `search_path = ''` |
| Service role in the app | Pass: the app holds no service-role key; writes go through checked RPCs |
| Session and workspace checked on the server | Pass: proxy, `requireUser()` on every page and action, `requireApiUser()` on API routes |
| Security headers | Pass: CSP (same policy as CFO Suite), HSTS, frame-ancestors none, X-Frame-Options, Referrer-Policy, Permissions-Policy, nosniff, noindex |
| Uploads | Pass: inputs sheet only, 5 MB limit, parsed on the server, never executed |
| Spreadsheet formula injection on export | Not applicable: the only download is a fixed template with no client data |
| Secrets in client bundle | Pass: only the Supabase URL and anon key are public, by design |
| Source maps | Pass: not served in production (Next default) |
| Core logic server-side | Pass (enforced 23 Dec, audit CFO-06): every covenant engine module (`src/lib/covenants/` metrics, engine, EBITDA bridge, periods, obligations, watchlist, PIK, forecast, deadlines, maturity, data quality, parser, template) imports `server-only`, so a build fails if a browser component imports one. Forms import only `*-labels.ts` modules (names, units, option lists); the covenant form gets its display text as a prop from the server page. `tests/bundle-guard.test.ts` (`pnpm build && pnpm test:bundle`) fails if any long literal of a server-only module is in `.next/static/chunks`. Before: 32 of 64 metric-definition literals, 11 of 22 EBITDA, 5 of 7 period and 4 of 4 obligation literals were in the browser build; after: none |
| Lender access | Pass: a lender sees only certificates sent to them, through definer functions that check the invitation |
| Audit trail | Pass: database triggers write every change to `cov.cov_activity`; it cannot be skipped from the app |
| Backups | Partial: manual copies in `cov_backup` before each migration; daily backups need Supabase Pro (first paid step) |

Open items (owner decisions, not code):
- The GitHub repository is still public: the owner approved making it private on 20 Dec, but repository settings can't be changed from the build environment, so the owner makes the switch on GitHub.
- Supabase leaked-password protection needs the Pro plan (refused on the free plan, 20 Dec). Until then the app checks new passwords itself against Have I Been Pwned (k-anonymity: only the first five characters of the hash leave the server) on sign-up and password change. Turn on Supabase's own check after the Pro upgrade.
- Rate limits on sign-in come from Supabase Auth; app-level limits on uploads and exports are a follow-up (CFO Suite has a pattern in `src/lib/rate-limit.ts`).
- Dependency and secret scanning in CI (Dependabot, gitleaks) not yet set up.
