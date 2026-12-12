# Verexon product family: design and platform spec

Shared by CFO Suite, M&A War Room and Covenant Engine. Source of truth for look, feel and platform behaviour. CFO Suite (repo nadeemuzzaman/verexon-cfo-suite) is the reference implementation; copy from it rather than re-inventing.

Owner: Nadeem Uz Zaman (Verexon Consultancy). Audience: CEOs, CFOs, boards and investors of Seed to Series C companies. Standard: MBB-grade, restrained, premium. No placeholder or dummy feature anywhere: every control does something real, or it isn't shown.

## 1. Brand

- Umbrella name is a platform setting (`cfo_settings.product_name`, default "Verexon"). Product titles are "<umbrella> CFO Suite", "<umbrella> M&A War Room", "<umbrella> Covenant Engine". Never hard-code the umbrella name in UI; read it from platform settings.
- Brand mark: gold tile (#C8A55A) with a navy/ink ascending ledger line. Component: `src/components/brand-mark.tsx` in CFO Suite.
- Footer line on auth screens: "© <year> Verexon Global Consulting (Pvt) Ltd. Confidential client workspace."
- Support email is a platform setting (`cfo_settings.support_email`); never hard-code it.

## 2. Colour

Dark is the default theme. Gold is the single accent and is used sparingly (brand mark, primary button, focus ring, active state). Never use several shades of gold to tell data series apart.

| Token | Dark | Light | Use |
|---|---|---|---|
| background | #0A0D12 | #F7F8FA | page |
| card | #10141B | #FFFFFF | panels |
| foreground | #E9EDF3 | #0B1220 | text |
| muted-foreground | #8A94A6 | #5A6475 | secondary text |
| border | #222936 | #E1E5EB | hairlines |
| primary | #C8A55A (gold) | #0E2A47 (navy) | buttons, active |
| brand | #C8A55A | #B08A35 | brand mark only |
| positive | #34C38F | #0F8A5F | favourable |
| negative | #F06A6A | #C93C3C | adverse |
| warning | #F5B544 | #B7791F | watch |

Categorical chart series, in this order (distinct hues of equal weight):

| # | Dark | Light | Name |
|---|---|---|---|
| 1 | #4C8DFF | #1F5FD6 | azure |
| 2 | #2EC4B6 | #0F9C8F | teal |
| 3 | #C8A55A | #B08A35 | gold |
| 4 | #9B8AFB | #6E5BD6 | violet |
| 5 | #F2836B | #D9654C | coral |
| 6 | #8FA3BF | #64748B | steel |
| 7 | #5BC0EB | #1B9BD1 | sky |
| 8 | #D98BB6 | #C2558F | rose |

Rules: positive/negative/warning are for meaning only, never as a series colour. Use the same colour for the same measure on every page (revenue azure, cash teal, EBITDA gold).

CSS variables: `--chart-1..8`, `--positive`, `--negative`, `--warning`, `--brand` (see CFO Suite `src/app/globals.css`).

## 3. Typography

- UI and numbers: Inter. All figures use `tabular-nums`.
- Page titles and report headings: Source Serif 4, 600, tight tracking (`font-heading`). Nowhere else.
- No em dashes in UI copy. Sentence case. Plain words; no hype.

## 4. Charts: pick the form that fits the data

| Data | Chart |
|---|---|
| A measure over time (cash, revenue, ratio) | Line; area only for a running balance |
| Several amounts per period, compared | Grouped bar |
| Composition over time | Stacked bar (max 6 parts; group the rest as "Other") |
| Composition at one point | Ranked horizontal bar (not pie); donut only for 2 to 4 parts |
| A bridge (opening to closing, budget to actual, EBITDA bridge, cash bridge) | Waterfall |
| Amount plus a rate (revenue and margin %) | Combo: bars + line on a right axis |
| Projection with scenarios | Lines, with the base case dashed |
| Target vs actual for one KPI | Bullet / progress bar with the target marked |

Always: label units on the axis or in the subtitle (currency code and scale), short axis ticks (1.2M), full figures in tooltips, no 3D, no gradients on bars, light gridlines on the value axis only, legend only when there is more than one series.

## 5. Numbers

- Every product reports in US dollars with the $ sign (owner's decision, 12 Dec 2026). The client chooses only the scale (`cfo_clients.display_units`: full, thousands, millions). Use the shared formatter (`src/lib/format-prefs.ts`: `makeMoneyFormatters`, client hook `useMoney()`); never write a currency symbol by hand.
- Missing is not zero: show "n/m" for not meaningful and "Not available" with the reason when an input is missing.
- Negatives with a leading minus; favourable/adverse colour only on variances.

## 6. Platform: accounts and access (same in every product)

- Supabase Auth, email + password (12+ characters). Flow: public sign-up page (name, company, work email, password) → confirmation email → sign-in. Forgot password and resend confirmation included.
- One private workspace per company, created at sign-up by a database trigger; every query filtered by the signed-in user's workspace id on the server. RLS on, no policies for anon/authenticated; service role server-side only.
- Optional approval of new sign-ups (platform setting), holding page for pending/paused accounts, admin page "Clients and access" for platform admins.
- Site URL and redirect URLs are configuration (Supabase Auth URL settings; the app builds links from the request origin), so moving to Verexon's own domain needs no code change.
- Email sender: Supabase's built-in mailer until custom SMTP (Hostinger mailbox on Verexon's domain) is switched on in Supabase; then branded templates with token_hash links.

## 7. Settings: three layers

| Layer | Who changes it | Storage | Examples |
|---|---|---|---|
| Platform | Platform admin | `cfo_settings` (one row) | umbrella name, support email, sign-up approval |
| App | Platform admin | `cfo_app_settings` (one row per app: `cfo_suite`, `war_room`, `covenant_engine`) | app defaults, feature switches |
| Client | Workspace owner | columns on the workspace (`cfo_clients`) | company name, display units, targets (currency is fixed to USD) |

A client value overrides the app default. All controls live in one Settings page with sections: Account, Workspace, <App>, Platform, Shortcuts, Status. Keyboard shortcuts are listed under Settings > Shortcuts, not in the header.

## 8. Layout

- Sidebar: brand mark + product title, company name underneath; groups by job to be done; admin group only for platform admins.
- Header: breadcrumb left; signed-in user's name and company right; theme toggle.
- Page: serif title, one-line description, then KPI tiles, then the main chart, then detail tables.
- Every page must work on real data, sample data (clearly badged "Sample data") and empty data (an empty state that says what to upload).

## 9. Data quality

Assume the source data may be prepared by an inexperienced accountant. Validate every upload before it touches the database: required columns, numeric parsing, debits = credits within tolerance, duplicates, blank names, period label. Then check the result: balances on the unusual side (sign flips), code and name that disagree, retained earnings that don't roll forward (year-to-date or post-closing data), cash flow that doesn't explain the change in cash, negative balances, gaps, mixed period lengths and implausible jumps. Flag with the reason and where to fix it; never correct silently. Year-to-date income and expense figures are converted to the period's own activity only after the user confirms the basis; the fiscal year end is a workspace setting (default 31 December). Every adjustment is logged and visible on an Activity page. Reference: CFO Suite `src/lib/trial-balance-parser.ts` and `src/lib/data-quality.ts`.
