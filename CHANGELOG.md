# Changelog

All notable changes to this project will be documented in this file.

## [2.5.0] - 2026-12-12

### Added
- AI board commentary in the Board Pack: drafted from the validated figures only, every figure checked against the statements, editable, and printed only after the workspace owner approves it. Approval lapses if the figures change. Works with Anthropic, OpenAI-compatible services or Google, set by environment variables; off, with the rule-based analysis in place, when no key is set.

## [2.4.0] - 2026-12-12

### Added
- Financial Snapshot: a one-page result straight after the first upload. Data confidence with every check passed or flagged, a health score with its reasons, five KPIs, the three things that matter most, and next steps. Prints or saves as PDF. Linked from the upload result and the sidebar.

## [2.3.0] - 2026-12-12

### Added
- Year-to-date trial balances: the suite reads whether income and expense figures are year to date (from retained earnings and balances against the prior period), asks when it isn't clear, and converts confirmed year-to-date files into each period's own activity. The balance sheet is used as exported. The choice can be changed per period on the Data page.
- Fiscal year end per workspace (Settings, default 31 December).

### Fixed
- Accounts classified as other expenses are now included in the income statement.

## [2.2.0] - 2026-12-12

### Changed
- All figures are in US dollars ($) for every workspace; the currency choice was removed. The display scale setting stays.

### Added
- Data health checks that never change a figure: balances on the unusual side, account code and name that disagree, retained earnings that don't roll forward (year-to-date or post-closing data), cash flow that doesn't tie to the change in cash, negative balances, gaps, mixed period lengths, implausible jumps and very high receivable days. Shown on the Data page, flagged on the dashboard, listed in the board pack and logged with each upload.

## [2.1.0] - 2026-12-12

### Added
- Settings in three layers (migration 0005): Platform (brand name, support email, sign-up approval), CFO Suite (AI classification switch, default targets) and Workspace (company, reporting currency, display units, targets). Keyboard shortcuts listed in Settings.
- Board Pack: cover, headline KPIs, trends, performance against targets, statements with prior and year-ago comparison, commentary and flags; print or save as PDF.
- Export to Excel: income statement, balance sheet, cash flow and key metrics for every period.
- Trial balance template download on the Data page.
- Waterfall charts for the EBITDA bridge and a new cash bridge.

### Changed
- Every amount follows the workspace's reporting currency and display units.
- Alerts, health commentary and board pack flags use the workspace's own targets.
- New visual system: navy and gold, distinct chart series colours, Inter and Source Serif 4, dark by default. Product name and the signed-in user's name shown in the header.
- Uploads are fully validated before anything is saved: unreadable amounts, missing account names, total rows, negative values, duplicates, unbalanced trial balances (with likely causes and an explicit option to post the difference to a suspense account), unrecognised period labels and replacing an existing period.

## [2.0.0] - 2026-12-11

### Added
- Self-serve sign-up (`/sign-up`) with email confirmation and resend; one private workspace per company, created at sign-up; every query scoped to the signed-in user's workspace
- Optional approval of new sign-ups with a holding page (`/pending`); platform admin page **Clients and access** (`/admin`) to approve, pause and restore accounts
- Profile and company name editing in Settings
- Supabase Auth sign-in, password reset and invitation flow; session gate in `src/proxy.ts`; server-side checks on every page, server action and API route
- Executive Control Center on real data: cash, net burn, runway, run-rate, gross margin, burn multiple, health score with reasons, board flags
- Burn and Runway with a 36-month scenario planner; Working Capital with DSO, DPO, DIO and cash conversion; Variance Analysis against budget, prior period or last year, with EBITDA bridge and budget entry
- Trial Balance explorer with CSV export, Account Mapping with recalculation and optional AI suggestions, upload history with original-file download and period removal, Activity audit log, Settings and Help
- Database migrations: schema capture, security hardening, budgets
- Security headers and noindex

### Fixed
- Trial balance lines are now linked to their accounts, so Income, Expenses and recalculation use real data
- Periods are ordered by date rather than label text; ratios annualize by period length
- Balance sheet balances for pre-closing trial balances; financing cash flow includes equity raised
- Ratios on a zero or negative base show as n/m instead of NaN or Infinity
- Interpretation no longer treats a missing cash flow statement as zero and handles pre-revenue and loss-making companies

### Removed
- Template features that couldn't be real: corporate cards, investments, transfers, disbursements, notifications, market ticker, Redis, 3D globe

## [1.0.0] - 2026-04-13

History of the third-party starter template this product began from (see THIRD_PARTY_NOTICES.md). None of it is a licence grant for this product.

### Added

- **Dashboard** — Financial overview chart with datepicker, animated wallet cards (auto-swap + click), quick transfer with send simulation, monthly spending limit, money movement with period filters, recent transactions with company logos
- **Accounts** — Filterable account grid (checking/savings/crypto/investment), linked bank cards with colored borders, add account flow with loading simulation
- **Transactions** — 25 realistic entries with search, category/status/type filters, expandable row details, bulk select with CSV export, status badges (completed/pending/failed)
- **Transfers** — Send/receive/scheduled transfers with stat cards, tab filters, transfer list with cancel for scheduled, quick send with contact selector
- **Cards** — 3D flip card (CSS perspective + motion), freeze/unfreeze with overlay, daily limit slider, monthly usage progress, virtual card generator with creation animation, card thumbnail grid
- **Analytics** — 365-day spending heatmap (custom SVG), category donut with drill-down into subcategories, recurring charge detector with keep/review toggles, month-over-month comparison bar chart, AI insight cards with staggered entrance
- **Investments** — Portfolio allocation donut, holdings table with inline sparklines and live price simulation (3s updates with green/red flash), performance chart vs S&P 500 benchmark, watchlist with add/remove, horizontal scrolling live ticker (sticky, pauses on hover)
- **Budgets** — Animated SVG circular progress rings per category (overspent pulse red), savings goals with progress bars and on-track badges, spending calendar with daily amounts and intensity coloring, month projection with cumulative spend curve vs budget line
- **Settings** — 5 tabs (Profile, Security, Notifications, Billing, Appearance), left nav layout, 2FA toggle, active sessions with revoke, plan comparison, theme picker using next-themes
- **Notifications** — Full page with filter tabs (All/Unread/Transactions/Security/System), dismiss with exit animation, mark all as read
- **Notification dropdown** — Popover from sidebar bell icon showing latest 6 notifications, actionable items (accept/decline money requests, authorize devices, split bills) with loading simulation
- **Drag-and-drop dashboard** — Customizable widget layout using @dnd-kit with null strategy + pointerWithin collision, CSS Grid 12-col, DragOverlay, persisted to localStorage
- **Theme toggle** — Dark/light/system with shadcn contrast icon, next-themes
- **Dynamic sidebar** — Active state via usePathname, 3 groups (Daily/Money/Insights), notification badge count
- **Shared layout** — Route group `(dashboard)` with sidebar shell, clean URLs
- **Seed data** — 300+ realistic mock entries with types, `logo()` helper for company logos, `avatar()` helper
- **Local assets** — 37 company logos + 9 avatars served from /public (no external API calls)
- **Custom favicon** — SVG landmark icon matching Shadcn Fintech branding

### Infrastructure

- GitHub Actions CI (build + type check + lint)
- Professional README with badges, showcase image, sponsor section
