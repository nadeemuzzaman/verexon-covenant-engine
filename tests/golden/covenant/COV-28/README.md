# COV-28 (High, new): test-date EBITDA adjustments (run-rate synergies) accumulate across the LTM window

## Hand calculation
Net debt 420, reported EBITDA 25 a quarter (LTM 100), net leverage max 4.00x. The 31 Dec 2026 certificate claims run-rate synergies of 10 (savings actioned, not yet in the numbers, "as if realised on the first day of the Relevant Period"); by 31 Mar 2027, 2 have been realised, so the 31 Mar 2027 certificate claims 8.

| Test date | Agreement: covenant EBITDA | Agreement ratio | Main: add-backs summed over LTM periods | Main ratio |
|---|---|---|---|---|
| 31 Dec 2026 | 100 + 10 = 110 | 3.82x (watch) | 10 | 3.82x |
| 31 Mar 2027 | 100 + 8 = 108 | 3.89x (watch) | 10 + 8 = 18 -> 118 | 3.56x (compliant, headroom overstated) |
| 31 Dec 2026, same 10 entered on each 2026 quarter | 110 | 3.82x | 40 -> 140 | 3.00x |

The claim stays in later tests until its period leaves the LTM window (up to three more quarters) and is added again on top of each new claim. Because the cap is a % of EBITDA, the overall cap can hide part of the error but not remove it. There is no way to enter the correct figure in the current model without negative balancing entries. Pro forma acquisition EBITDA recorded on the completion quarter has the same problem: in the deep-pass hand case a 30 pre-completion add-back booked on Q4-2025 kept counting in full at 31 Mar, 30 Jun and 30 Sep 2026 (Sep 2026: main 3.00x; correct 480 / 130 = 3.69x).

## Market basis
LMA leveraged "Consolidated EBITDA ... including the amount of cost savings and synergies ... reasonably anticipated to be realised within [12-18] months ... calculated on a pro forma basis as though realised on the first day of the Relevant Period, net of the amount of actual benefits realised during such Relevant Period" (and the LSTA equivalent). It is a single figure per Relevant Period, re-measured at each test date, typically capped at 15-25% of EBITDA and limited to actions taken within a window.

## Proposed fix
Model run-rate synergies (and optionally pro forma acquisition/disposal adjustments) as per-test-date figures attached to the test date, not as period flows; show the realisation-window date and the "net of realised" calculation; warn when a test-date category is entered on several periods of one LTM window.
