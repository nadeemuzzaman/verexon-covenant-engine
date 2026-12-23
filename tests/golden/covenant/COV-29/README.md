# COV-29 (Medium, new): a 12-month projection beats four actual quarters in the LTM build

## Hand calculation
Actual quarters 2026: EBITDA 25 each (LTM 100), debt 380. The borrower also loaded its FY2026 budget as a 12-month projected period (EBITDA 120). Year-end test 31 Dec 2026, max 4.00x.
- Correct: 380 / 100 = **3.80x**, watch (5% headroom), actual.
- Main: `selectLtmPeriods` takes the longest period ending at the cursor, so it uses the budget: 380 / 120 = 3.17x, compliant, flagged "projected". The balance side uses the shortest period (the actual quarter), so the calculation mixes budget flows with actual balances.

Effect: dashboard and lender view show a budget-based result for a past test date; the certificate for that date is refused ("uses projected inputs") although actuals exist, until the budget row is deleted.

## Market basis
Covenants are tested on the financial statements delivered under the information undertaking (actual quarterly management accounts / audited annual accounts). Budgets are delivered separately and never enter a compliance test.

## Proposed fix
In `selectLtmPeriods` and `pointBalance`, filter or rank actual periods ahead of projections (`isProjection` false first), then by length; use a projection only for months no actual period covers, and flag the mix.
