# COV-27 (High, new): finance charges are not annualised for the first test dates after closing

## Hand calculation
Closing (LBO / refinancing) 1 Jan 2025. EBITDA 25 a quarter (LTM 100 throughout). Pre-closing interest 1 a quarter on the target's old 40 of debt; post-closing interest 10 a quarter on 400 of new senior debt; scheduled principal 10 a quarter from Q1 2025. Interest cover minimum 3.00x.

| Test date | Months since closing | Annualised finance charges | Interest cover (agreement) | Main: LTM interest | Main ICR |
|---|---|---|---|---|---|
| 31 Mar 2025 | 3 | 10 x 4 = 40 | 2.50x Breach | 1+1+1+10 = 13 | 7.69x Compliant |
| 30 Jun 2025 | 6 | 20 x 2 = 40 | 2.50x Breach | 22 | 4.55x Compliant |
| 30 Sep 2025 | 9 | 30 x 4/3 = 40 | 2.50x Breach | 31 | 3.23x Compliant |
| 31 Dec 2025 | 12 | 40 (no annualisation needed) | 2.50x Breach | 40 | 2.50x Breach |

DSCR (min 1.20x): 31 Mar 2025 agreement 100 / ((10 + 10) x 4) = 1.25x; main 100 / (13 + 10) = 4.35x. The error is always in the borrower's favour after a leveraging event, and it hides a breach on the first three quarterly tests. A newco with fewer than four quarters of history gets "Data needed" instead of an annualised leverage test (see deep-pass notes).

## Market basis
- LSTA / US leveraged credit agreements: "Consolidated Interest Expense for the Test Periods ending on the last day of the first three fiscal quarters after the Closing Date shall be [actual since Closing] multiplied by 4, 2 and 4/3 respectively".
- LMA leveraged (senior facilities agreement, financial covenants schedule): Finance Charges for the first Relevant Periods are calculated "on a pro forma basis as if the Facilities had been drawn on the first day of the Relevant Period" or annualised from the Closing Date. GCC acquisition facilities following LMA use the same.

## Proposed fix
Covenant (or facility) setting "annualise finance charges from [closing date]" with method (annualise actual since closing, or pro forma full-period at the closing capital structure); apply to interest cover, DSCR/FCCR debt service and, for a newco, to EBITDA; show the annualisation factor on the calculation and the certificate.
