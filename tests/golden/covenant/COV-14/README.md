# COV-14 (Medium): forward headroom ignores PIK interest

## Hand calculation
Debt 1,000 at 31 Dec 2026, all interest PIK at 10% a year compounding quarterly; no cash interest, no amortisation. EBITDA 25 a quarter (10% margin on 250 revenue), no tax, capex or leases.

| Quarter end | Debt with PIK (1000 x 1.025^n) | Main | Cash (25 a quarter) |
|---|---|---|---|
| 31 Mar 2027 | 1,025.00 | 1,000 | 25 |
| 30 Jun 2027 | 1,050.63 | 1,000 | 50 |
| 30 Sep 2027 | 1,076.89 | 1,000 | 75 |
| 31 Dec 2027 | 1,103.81 | 1,000 | 100 |

Projected net leverage at 31 Dec 2027: (1,103.81 - 100) / 100 = **10.04x**; main 9.00x. The understatement grows with time and rate (about rate x years of leverage).

## Market basis
PIK interest (unitranche, holdco PIK notes, mezzanine, GCC private credit) is capitalised and forms part of Borrowings / Total Net Debt under LMA and LSTA definitions. It is a Finance Charge for interest cover (accrued, whether paid or capitalised) but not cash debt service for DSCR/cashflow cover.

## Proposed fix
In `project()`, add PIK interest to debt each quarter for facilities with a PIK rate (keep it out of cash interest), note it on the forward certificate. Also see COV-30 (cash vs PIK interest split in actuals).
