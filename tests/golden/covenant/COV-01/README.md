# COV-01 (Critical): equity cure must carry into later LTM tests

## Hand calculation
Quarterly EBITDA 25, total debt 450, cash nil, net leverage max 4.00x. Cure of 20 recorded at the 31 Dec 2025 test.

| Test date | LTM window | LTM EBITDA | Deemed cure in window | Covenant EBITDA | Net debt / EBITDA | Expected |
|---|---|---|---|---|---|---|
| 31 Dec 2025 | Jan-Dec 2025 | 100 | 20 (Q4-25) | 120 | 450 / 120 = 3.75x | Cured |
| 31 Mar 2026 | Apr 25-Mar 26 | 100 | 20 (Q4-25) | 120 | 3.75x | Compliant (watch: headroom 6.25% < 10% buffer) |
| 30 Jun 2026 | Jul 25-Jun 26 | 100 | 20 | 120 | 3.75x | Compliant |
| 30 Sep 2026 | Oct 25-Sep 26 | 100 | 20 | 120 | 3.75x | Compliant |
| 31 Dec 2026 | Jan-Dec 2026 | 100 | none | 100 | 4.50x | Breach |

Main today: 31 Mar, 30 Jun and 30 Sep 2026 all show **Breach 4.50x**.

Interest-cover variant (same root cause): EBITDA 20/quarter, interest 10/quarter, min 2.50x, cure 30 at 31 Dec 2025.
- 31 Dec 2025: (80 + 30) / 40 = 2.75x, Cured (uncured 2.00x).
- 31 Mar 2026: LTM Apr 25-Mar 26 still contains Q4-25, so (80 + 30) / 40 = 2.75x, Compliant. Main today: Breach 2.00x.

## Market basis
- LMA leveraged facilities (equity cure clause) and LSTA/US "EBITDA cure": the Cure Amount is deemed to increase EBITDA for the Relevant Period ending on the cured Test Date and, for subsequent Relevant Periods, "for each of the Relevant Periods which include the [quarter] in respect of which the cure was made". So it stays for the next three quarterly tests.
- Typical GCC bilateral and club facilities that use an EBITDA cure follow the same LMA wording.

## Proposed fix (engine)
Attach the cure to the cured quarter; add it to LTM EBITDA for every test whose LTM window contains that quarter; show "deemed EBITDA from cure dated X" in the bridge; count cures per cure event.
