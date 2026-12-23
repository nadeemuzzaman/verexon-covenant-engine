# Verexon Covenant Engine

Covenant compliance monitoring for borrowers and lenders. A finance team records each facility and its covenants, enters or uploads period financials, and the engine tests every covenant at every test date: the ratio, the threshold in force, headroom, the cushion in plain money, and whether a breach is projected. It then prepares a compliance certificate that moves through draft, reviewed and approved. Built and operated by Verexon Consultancy as part of the Verexon platform, alongside the CFO Suite.

All amounts are in US dollars.

## What it does

| Area | What the user gets |
|---|---|
| Overview | KPI tiles (in breach, on watch, next test, lowest headroom), a ranked "what needs attention" briefing, headroom chart, exposure by status |
| Facilities | Facility register, covenants per facility, full calculation breakdown per test, trend against threshold, test history, cures and waivers |
| Financial inputs | Grid of periods per borrower, manual entry, Excel/CSV upload, import from CFO Suite, data checks with a review step |
| Test calendar | Every past, current and upcoming test date, with filters (breach, watch, projected) |
| Certificates | Prepare a compliance certificate from actuals, review, approve or withdraw; printable, with signature block, disclaimer and an inputs fingerprint |
| Borrowers | Borrower register (one borrower in borrower mode, a portfolio in lender mode) |
| Activity | Audit log of every change, by person and time |
| Settings | Account, Workspace, Covenant Engine (app), Platform, Shortcuts, Status |
| Help | Metric library with formulas, status meanings, how-to steps, disclaimer |
| Admin | Client list and access status (platform admins only) |

### One engine, two perspectives
A workspace is set to **borrower** (monitoring its own facilities) or **lender** (monitoring a portfolio of borrowers). The calculation is identical; navigation, wording and the briefing adapt. The setting is under Settings > Workspace.

## Architecture

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, `proxy.ts`), React 19, TypeScript |
| UI | Tailwind CSS v4, shadcn/ui on Base UI, Recharts, Inter and Source Serif 4; dark theme by default per the Verexon design spec |
| Auth and data | Supabase (Auth + Postgres) via `@supabase/ssr` |
| Spreadsheets | ExcelJS for the upload parser and the downloadable template |
| Tests | Vitest: 37 tests on the calculation engine, parser and data checks, including bad-data cases |
| Hosting | Vercel (moving to Nadeem's own domain later) |

Code map:

```
src/lib/covenants/   engine, metrics, periods, data checks, parser, formatting (pure, unit tested)
src/lib/             workspace context, data loading, certificates, sample data, branding
src/app/(auth)/      sign-up, confirm, sign-in, forgot and reset password
src/app/(dashboard)/ all signed-in pages and server actions (actions.ts)
src/app/api/template the Excel input template
supabase/migrations/ cov_0001_covenant_engine.sql, cov_0002_controls_hardening.sql
```

### Shared Supabase project and tenancy
Covenant Engine uses the CFO Suite's Supabase project, with its own tables prefixed `cov_`. Sign-up, profiles, workspaces (clients), memberships and platform settings are shared with the CFO Suite (`cfo_profiles`, `cfo_clients`, `cfo_memberships`, `cfo_settings`), so one Verexon login works across products. **This shared-database choice is provisional and pending Nadeem's review.**

### Security model (no service-role key)
This app holds no Supabase service-role key. Every table has row-level security; signed-in users only reach rows where `client_id = cov_current_client()`. Platform and workflow operations run through `SECURITY DEFINER` database functions that check the caller's role: `cov_context`, `cov_update_workspace`, `cov_update_profile`, `cov_update_platform`, `cov_update_app_settings`, `cov_admin_clients`, `cov_admin_set_status`, `cov_cfo_periods`, `cov_certificate_transition`, `cov_workspace_people`. Certificates can only be inserted as drafts by their preparer; status changes go only through `cov_certificate_transition`. A suspended user loses access at once. This differs from the platform note that platform tables are written only with the service role; it was done on purpose so that no secret key lives in this app.

Every insert, update and delete on `cov_` tables is written to `cov_activity` by a database trigger.

### Controls enforced in the database
| Control | Rule |
|---|---|
| Deleting a borrower or facility | Owner or admin only (sample data excepted) |
| Reviewing a certificate | Not by its preparer when the workspace has more than one member; inputs fingerprint must still match |
| Approving a certificate | Owner or admin only; not by its reviewer when the workspace has more than one member; fingerprint must still match |
| Withdrawing an approved certificate | Owner or admin only |
| Changing a certificate's status | Only through `cov_certificate_transition`; direct updates are refused |

## Covenant calculation logic

### Metrics

| Metric | Formula | Test |
|---|---|---|
| Net leverage | (Total debt - Cash) / LTM adjusted EBITDA | Maximum |
| Total leverage | Total debt / LTM adjusted EBITDA | Maximum |
| Interest cover | LTM adjusted EBITDA / LTM interest expense | Minimum |
| Debt service cover (DSCR) | (LTM adjusted EBITDA - LTM cash taxes - LTM capex) / (LTM interest + LTM scheduled principal) | Minimum |
| Fixed charge cover (FCCR) | As DSCR, with LTM lease payments added to fixed charges | Minimum |
| Current ratio | Current assets / Current liabilities at the test date | Minimum |
| Minimum liquidity | Cash at the test date | Minimum |
| Minimum net worth | Total equity at the test date | Minimum |
| Minimum tangible net worth | Total equity - intangibles and goodwill, at the test date | Minimum |
| Maximum capex | LTM capital expenditure | Maximum |
| Gearing | Total debt / Total equity at the test date | Maximum |
| Minimum revenue | LTM revenue | Minimum |
| Minimum EBITDA | LTM adjusted EBITDA | Minimum |

Adjusted EBITDA = reported EBITDA + permitted adjustments (add-backs). A blank add-back counts as zero; every other blank stays blank.

### Periods and LTM
- Each period has an end date and a length in months. Mixed lengths are allowed.
- For a test date, the engine selects periods that together cover exactly the twelve months ending on that date, with no month counted twice. If the twelve months cannot be covered exactly, the metric is **not available**; it is never estimated.
- Balance-sheet items are taken from the period ending on the test date.
- **Blank is not zero.** A missing required figure makes the test not available and is listed as an input check.
- **Actuals before projections.** The twelve months use actual periods wherever they cover the months; a projection (for example a full-year budget) fills only months no actual covers.
- **Annualised after closing.** An interest cover, debt service or fixed charge covenant can record the facility's closing date. For test dates whose twelve months start before it, interest (and scheduled principal for debt service and fixed charge cover) since closing is annualised (× 12 / months since closing), as LMA and LSTA agreements provide for the first test dates after an LBO or refinancing. With no figures at all before closing (a new company), every twelve-month figure is the figure since closing, annualised. The calculation and certificate show the factor.
- **Run-rate figures are not flows.** Each itemised adjustment counts either as its period's own flow (restructuring, one-off items) or as one figure stated as at that period end for the twelve months ending then (run-rate synergies and pro forma acquisition EBITDA, the default for those two kinds). A test-date figure counts only at the test on that date and is never added to claims made at earlier tests. Run-rate kinds entered as flows on several periods of one twelve months are flagged.
- **Overall add-back cap scope.** Each kind of add-back is inside or outside the agreement's overall cap; new definitions start with pro forma acquisitions and non-cash items outside it, as most agreements draft. On the "after adjustments" basis the base includes the uncapped add-backs.
- **Precision.** Figures uploaded in thousands or millions are kept to the cent, and results are compared with the threshold at nine decimals, so a ratio exactly at the limit is met.

### Thresholds, step-downs and timing
- Each covenant has an operator (at most / at least), a threshold, optional step-downs (dated threshold changes) and a frequency (monthly, quarterly, half-yearly, annually) from a first test date.
- The threshold in force at a test date is the latest step-down on or before it.
- Watch buffer: a passing test moves to **watch** when headroom is below the buffer (default 15%, set at app, workspace or covenant level; the most specific wins).

### Headroom and cushion
- Headroom % = distance between the actual value and the threshold, as a share of the threshold.
- Cushion = how far the underlying driver (EBITDA, cash flow available, current assets, equity or cash) can fall before a breach, in dollars and as a share of its current level.

### Edge cases (decided, not guessed)
- Leverage with zero or negative EBITDA: forced **breach** (the ratio has no meaning).
- Gearing with zero or negative equity: forced **breach**.
- Cover ratios with no interest or debt service, or a current ratio with no current liabilities: forced **pass**, with a note.

### Cures, waivers and resets
- **Equity cure**: an amount applied to EBITDA, cash, equity or current assets as the metric defines; limited by the covenant's maximum number of cures, counted in test-date order. A cure beyond the limit is recorded but not applied, and the test says so.
- **Leverage cure type** (set per covenant, as the agreement provides): *deemed EBITDA* adds the cure to EBITDA of the tested quarter, and that deemed EBITDA stays in every later LTM test whose twelve months still include the cured quarter (the next three quarterly tests), shown as a bridge line; *debt cure* applies the cash to reduce net debt (net leverage) or repay debt (total leverage) for that test only. Only a cure that actually cured its own test carries forward. The certificate notes which treatment was used.
- **Cure limits** count only cures that were applied: a cure recorded for a test that passed without it, or one refused, uses nothing up (and the test says so). A covenant can bar cures at consecutive test dates. A cure recorded on a covenant that can't be cured (capex, revenue) is flagged, not silently ignored. A cure that is not enough is still shown in the calculation (the ratio after it), with the breach.
- **Waiver**: the test is marked **waived**; the value is still shown.
- **Threshold reset**: an amended threshold for that test date.

### Statuses

| Status | Meaning |
|---|---|
| Pass | Inside the threshold with headroom above the watch buffer |
| Watch | Inside the threshold, headroom below the buffer |
| Breach | Outside the threshold, or a forced breach |
| Cured | A breach cured by an equity cure |
| Waived | A breach waived by the lender |
| Not available | Inputs missing or the twelve months cannot be covered |
| Upcoming | Test date in the future with no actuals yet |

Projected periods (flagged as projections) produce projected results that feed the briefing ("projected to breach at ...") but are never used in a certificate.

## Data flow

```
Manual entry --+
Excel / CSV ---+--> cov_financials --> data checks --> review --> engine --> tests, briefing, charts
CFO Suite -----+                                                       \--> certificate (actuals only)
```

### Inputs
Per period: revenue, EBITDA, permitted adjustments, interest expense, scheduled principal, lease payments, cash taxes paid, capex (flows); cash, total debt, current assets, current liabilities, total equity, intangibles (balances).

**Upload** (Excel or CSV; template at Financial inputs > Download template): one column per period; rows for "Period end", "Months in period", "Projection" (yes/no) and "Units" (units, thousands, millions); one row per field. Row labels are matched against common aliases. Unrecognised rows are reported; duplicate rows and unreadable cells block the upload with cell references; periods that already exist are replaced only when "Replace existing periods" is ticked.

**CFO Suite import** reads the client's figures from the CFO Suite view `cfo_covenant_inputs`. The view is closed to browser roles; this app reads it only through `cov_cfo_periods()`, a `SECURITY DEFINER` function granted to signed-in users that returns rows for the caller's own workspace only. It flags, and never silently corrects: no cash-flow statement (capex and principal left blank), year-to-date basis not confirmed, a balance sheet that does not balance, and tax being a charge rather than cash paid.

**Provisional results.** Any test result that rests on an input period with an unreviewed warning (including the CFO Suite flags above) is shown as "provisional", with the reasons listed on the facility page, until someone reviews that period.

### Data checks
Missing required figures; negative outflows; negative cash, debt or revenue; EBITDA above revenue; add-backs above 25% of EBITDA; zero current liabilities; cash above current assets; implausible implied interest rate; a figure moving more than three times period on period; overlapping periods; gaps in the series. When the app setting "require input review" is on, warnings must be reviewed (with a note) before a certificate can be approved.

### Certificates
Prepared only from actuals and only when every covenant on the facility has a result. The snapshot and a SHA-256 fingerprint of the inputs are stored. Review and approval check the fingerprint again, so a certificate cannot be approved on figures that changed after it was prepared. One live certificate per facility and test date.

## Settings layers

| Layer | Who | What |
|---|---|---|
| Platform | Platform admin | Platform name, support email, whether new sign-ups need approval (shared with CFO Suite) |
| App (Covenant Engine) | Platform admin | Default watch buffer, require input review, certificate disclaimer |
| Workspace (client) | Workspace owner or admin | Company name, display units, fiscal year end, perspective, watch buffer, certificate signatory |
| Account | Each user | Name |

Keyboard shortcuts are listed only under Settings > Shortcuts.

## Environment variables (names only)

| Name | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase publishable (anon) key |
| `ALLOWED_EMAILS` | Optional allow-list of emails or domains for sign-up |

No secret keys are used by this app.

## Deploy

1. Apply `supabase/migrations/cov_0001_covenant_engine.sql`, then `cov_0002_controls_hardening.sql`, to the Supabase project. Both are additive, touch only `cov_` objects and need the CFO Suite migrations first.
2. In Supabase Auth, add the app's `/auth/callback`, `/auth/confirm` and `/**` URLs to the redirect allow-list.
3. Set the environment variables in Vercel and deploy from `main`.
4. In the CFO Suite Vercel project, set `NEXT_PUBLIC_COVENANT_ENGINE_URL` to this app's URL so the CFO Suite shows its Covenant Engine tile.

Local development: `pnpm install`, then `pnpm dev`. Checks: `pnpm test` (includes the audit's golden cases in tests/golden/covenant), `pnpm test:sql` (needs a local Postgres 16: `PSQL="psql -h <host> -p <port> -U postgres" pnpm test:sql`; builds a throwaway database from every migration and runs supabase/test and the golden SQL cases), `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm build`.

Environment: `COV_RATE_LIMIT_SECRET` (server only, 32+ random characters) keys the sign-in, sign-up and email rate limits with an HMAC, so nobody can compute the key that would lock a known email out (audit COV-07). Without it the limits still work on the earlier public hash and a warning is logged.

## Pending with Nadeem

| Item | Why it matters |
|---|---|
| Confirm the shared Supabase project, or ask for a separate one | Data separation and future scaling |
| Custom SMTP sender on his domain in Supabase | Without it, confirmation emails come from Supabase's built-in sender, which only reaches project members and is rate-limited |
| Umbrella product name | Branding across the products |
| Own domain instead of Vercel | Professional URL and email sender |
| Repository visibility | The repository is a public fork; he chose not to change it for now |
| Certificate disclaimer wording | Legal review of the default text (editable in Settings > Covenant Engine) |
| Older copy on his PC | Whether to sync it or keep it as a backup |

## Release notes

### Audit fixes, second round (23 December 2026, not yet released; migration cov_0019)
- Interest cover and debt service annualise finance charges from a recorded closing date for the first test dates after closing (COV-27: 7.69x shown before, 2.50x now, a breach of 3.00x).
- Run-rate synergies and pro forma acquisition EBITDA are one figure as at the test date, not summed across the twelve months (COV-28: 3.56x before, 3.89x now).
- Actual periods win over projections in the twelve months (COV-29); the overall add-back cap covers only the kinds the agreement puts under it (COV-09); cure limits count only applied cures, consecutive cures can be barred, a cure on a covenant that can't be cured is flagged (COV-10); figures in thousands or millions are kept to the cent and compared at nine decimals (COV-11).
- Compliance certificates say which covenants were met, met after a cure, or not met and waived, state the amount outstanding as at the test date, and confirm that no Default is continuing or describe it (COV-12; template wording to be approved by counsel).
- Forward headroom accretes PIK interest to debt, defaulting from the PIK facilities (COV-14).
- Rate limiter: limits and windows held by the database, per-user buckets keyed on the signed-in user, security events capped, account keys HMAC'd with a server secret (COV-07).
- Dependabot (npm and GitHub Actions, weekly, minor and patch grouped); exceljs's unzipper and uuid pinned to patched versions; `pnpm audit --prod` clean (PLAT-02).

### Audit fixes (23 December 2026, not yet released)
- Equity cures carry into later LTM tests that still contain the cured quarter (no false breach after a cure); each leverage covenant records whether the agreement uses an EBITDA or a debt cure.
- Certificates are prepared, deleted and signed off only through database functions; review and approval compare the stored results with a fresh calculation; the lender sees only approved, sent certificates.
- Financial inputs: the reviewer is always the person who reviewed, flags can't be cleared without changing figures, and "CFO Suite" figures must match CFO Suite.
- Sample flag fixed at creation; facilities with approved or sent certificates can't be deleted.
- Safe redirects after sign-in and from email links; Next.js 16.5.3; proprietary licence notice.

### v1.1 (13 December 2026)
- Results that rest on unreviewed inputs, including CFO Suite figures with provenance flags, are marked provisional with the reasons shown.
- Segregation of duties on certificates: preparer, reviewer and approver must differ in a team workspace; review also checks the inputs fingerprint.
- Withdrawing an approved certificate and deleting borrowers or facilities are limited to the owner or admin in the database, not only in the app.
- Database performance: indexes cover every tenant foreign key, and access policies evaluate the workspace once per query (Supabase advisor findings cleared).
- Fixed a breadcrumb layout fault that caused a page error on detail pages.
- Equity cures beyond the facility's permitted number are no longer applied, even if the covenant is edited after the cure was recorded; the test says why.
- Figures written with both brackets and a minus sign are refused as ambiguous instead of being read as positive.
- 14 more tests for bad data and edge cases (37 in total).

### v1.0 (December 2026)
- Rebuilt on the Verexon platform base shared with CFO Suite: sign-up with email confirmation, sign-in, password reset, layered settings, dark theme, product and user name in the header.
- Covenant calculation engine with 13 metrics, exact LTM selection, step-downs, watch buffer, cures, waivers, resets, forced edge cases, headroom and cushion; 23 unit tests at release.
- Excel/CSV upload with template, CFO Suite import, data checks and review.
- Test calendar, projections and briefing.
- Compliance certificate workflow with fingerprint check and printable output.
- Borrower and lender perspectives, audit log, admin, help.
- Removed the starter template's demo modules.
