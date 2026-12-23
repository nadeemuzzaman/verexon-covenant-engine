# COV-09 (Medium): overall add-back cap applied to every positive adjustment

## Hand calculation
Case A: reported LTM EBITDA 100; pro forma EBITDA of an acquisition 40 (Jan-Sep 2025, before completion); run-rate synergies 10; definition: synergies/cost savings capped at 15% of EBITDA before adjustments.
- Agreement: 100 + 40 + min(10, 15) = **150**. Main: all 50 is put under the 15% cap, so 100 + 15 = 115. Net leverage on 450 of net debt: 3.00x (right) vs 3.91x (app).

Case B: reported 100; synergies 15, restructuring 15 (together capped at 25% of EBITDA), pro forma 40 (uncapped).
- Agreement: 100 + 40 + min(30, 25) = **165**. Main: min(70, 25) = 125. A minimum EBITDA covenant of 160 shows a false breach.

## Market basis
LMA leveraged "Consolidated EBITDA" and LSTA-style definitions add back pro forma EBITDA of acquired entities for the full Relevant Period without a cap (the cap, typically 15-25% and often 20-25% in sponsor deals, sits on "cost savings, operating improvements and synergies" and frequently also restructuring and non-recurring items). Non-cash charges (impairment, share-based pay) are normally uncapped. GCC bank facilities that copy LMA language follow the same pattern; some cap "exceptional items" separately.

## Proposed fix
Per category a flag "counts towards the overall cap" (default yes for synergies, restructuring, one-offs; no for pro forma acquisitions and non-cash), or named cap groups; show which categories the cap covered on the bridge.
