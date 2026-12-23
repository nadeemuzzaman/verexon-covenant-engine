# COV-02 (High): no net-debt (cash) cure; every leverage cure is treated as deemed EBITDA

## Hand calculation
LTM EBITDA 100 (25 a quarter), total debt 450, cash nil, net leverage max 4.00x. Uncured: 4.50x.

| Cure | Treatment | Calculation | Result | Main today |
|---|---|---|---|---|
| 20 | Net debt cure (agreement) | (450 - 20) / 100 | 4.30x, Breach | Cured 3.75x |
| 60 | Net debt cure | (450 - 60) / 100 | 3.90x, Cured | Cured 450/160 = 2.81x |
| 60, next test | Net debt cure is for the cured test only | 450 / 100 | 4.50x, Breach | (no carry) |
| 20 | EBITDA cure (guard) | 450 / 120 | 3.75x, Cured | Cured 3.75x |

An EBITDA cure has a leverage effect of cure x leverage (20 deemed EBITDA is worth about 80 of debt at 4x), which is why lenders in many LMA-based and most GCC facilities insist on a cash/net-debt cure, often with a prepayment requirement and "deemed reduction for the relevant test only".

## Market basis
- LMA leveraged and investment-grade templates leave the cure mechanism to negotiation; the two standard options are (a) EBITDA cure (sponsor-friendly) and (b) cash cure applied to reduce Net Debt / Borrowings (lender-friendly), sometimes "prepaid in accordance with clause [Mandatory prepayment]".
- GCC bank-led facilities (UAE, KSA, Qatar) mostly use the cash cure, frequently with mandatory prepayment of the cure amount.

## Proposed fix
Per covenant `cureType` (EBITDA, net debt, cash, borrower elects); apply a net-debt cure as a reduction of net debt for that test only; show the treatment on the certificate; optional "cure must be prepaid" flag that also reduces total debt in later tests once prepaid.
