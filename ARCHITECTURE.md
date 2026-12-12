# Architecture

## Data flow

```
Upload (.xlsx/.csv)
  └─ /api/upload  (auth check, 10 MB limit, original archived to private storage)
       ├─ Trial balance detected
       │    ├─ classify accounts (account number, then name keywords)    lib/account-classifier.ts
       │    ├─ store accounts + lines linked by account_id               cfo_accounts, cfo_trial_balance_lines
       │    └─ regenerate every trial-balance period in date order       lib/period-recompute.ts
       │         └─ build statements from classified lines              lib/statement-generator.ts
       └─ Finished statements detected
            └─ parse by sheet and label, log every correction           lib/statement-file-parser.ts
  └─ cfo_financial_periods (one row per period: income statement, balance sheet, cash flow)

Pages (server components)
  └─ lib/cfo-data.ts → periods (real, or the sample company) + lib/cfo-metrics.ts
       ├─ burn, runway, burn multiple, Rule of 40, working capital days
       ├─ health score (4 pillars, each with its reason)
       └─ board flags (rule-based)
  └─ lib/financial-interpretation.ts → plain-English commentary
```

## Key decisions

- **Periods are ordered by parsed date, not by label text** (`lib/periods.ts`), so "Mar 2026" follows "Dec 2025", and monthly, quarterly and annual uploads annualize correctly.
- **Statements are regenerated, not patched.** Reclassifying an account, uploading an earlier period or removing a period reruns generation for every trial-balance period in order, because each period's cash flow depends on the prior balance sheet.
- **Pre-closing trial balances are handled.** The period's net income is added to retained earnings so the balance sheet balances whether or not the books were closed. Equity raised is included in financing cash flow so the cash flow statement ties to cash for funded companies.
- **Budgets are stored per period and line** (`cfo_budgets`); EBITDA and gross profit are derived, not entered, so the plan is internally consistent.
- **AI is optional and advisory.** `lib/ai-classifier.ts` calls Google Gemini only when `GOOGLE_AI_API_KEY` is set and a user asks for suggestions. Results are stored as unconfirmed.

## Tenancy

The current deployment is one workspace per portal instance (the `Default Workspace` row in `cfo_clients`). Every table carries `client_id`, so moving to several workspaces per instance means resolving the client from the signed-in user instead of the default row; no schema change is needed.

## Not in scope yet

- Year-to-date trial balances: income and expense accounts must cover the period only. Supporting YTD exports needs a fiscal-year setting so prior YTD figures can be subtracted.
- Direct ledger connections (Xero, QuickBooks) instead of file uploads.
- The Python engine scaffold in `engine/` is unused; all calculation runs in TypeScript.
