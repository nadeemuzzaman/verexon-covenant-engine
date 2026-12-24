# COV-R9-02 (High, re-check 9): annualisation after closing counts the whole period in which closing fell

## Hand calculation
Closing 15 Feb 2025. New debt 400 at 10% (40 a year). No debt before closing. EBITDA 25 a quarter (LTM 100).
Quarterly interest: Q1 2025 = 5 (15 Feb to 31 Mar, 1.5 months), then 10 a quarter. ICR minimum 3.00x.

| Test date | Days since closing | Interest since closing | Annualised (x 365 / days) | ICR | App (8492ae1) |
|---|---|---|---|---|---|
| 31 Mar 2025 | 44 | 5 | 41.5 | 2.41x Breach | 12/3 x 5 = 20 -> 5.00x Pass |
| 30 Jun 2025 | 135 | 15 | 40.6 | 2.46x Breach | 12/6 x 15 = 30 -> 3.33x Pass |
| 30 Sep 2025 | 227 | 25 | 40.2 | 2.49x Breach | 12/9 x 25 = 33.3 -> 3.00x Watch (compliant) |
| 31 Dec 2025 | 319 | 35 | 40.0 | 2.50x Breach | no annualisation (12-month window), 35 -> 2.86x Breach |

The fix in 7d92e8b (COV-27) divides by the full length of the periods ending on or after closing, so the straddling quarter counts as 3 months of post-closing interest when it holds 1.5. Its note says the straddling period "is treated as if the post-closing structure applied for all of it", which is only right when closing falls on a period start. A twelve-month window that starts before a mid-quarter closing (31 Dec 2025 here) is not annualised at all because it covers 12 months of periods.

## Market basis
LMA leveraged facilities: for any Relevant Period ending before the first anniversary of the Closing Date, Finance Charges are those for the period from the Closing Date to the Test Date, multiplied by 365 and divided by the number of days elapsed. Deals close on any day, so the mid-quarter case is the normal one.

## Proposed fix
Annualise by days (or months to the day) from the closing date to the test date, apply it to every test whose twelve months start before closing (including the first full-year window), and ask for the post-closing part of the straddling period's finance charges (or warn that the whole period's figure must be post-closing only).
