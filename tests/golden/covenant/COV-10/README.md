# COV-10 (Medium): cure limits counted loosely; usual cure restrictions missing

## Hand calculation
A. Max 1 cure. 31 Dec 2025: debt 300 / EBITDA 100 = 3.00x, compliant; a cure of 20 was recorded anyway (not applied). 31 Mar 2026: 450 / 100 = 4.50x, breach; genuine cure 20 gives 450 / 120 = 3.75x. Expected: **Cured 3.75x**. Main: Breach ("the 1 permitted cure was already used").

B. Agreement: no cure in consecutive Test Periods. Cures recorded at 30 Sep 2025 and 31 Dec 2025, each enough on its own. Expected: Sep cured; Dec **Breach**, note that consecutive cures are not permitted. Main: both Cured.

C. Max capex 50; LTM capex 60, breach; a cure of 30 recorded. Capex covenants have no equity cure. Expected: Breach with a note that the cure can't apply to this covenant. Main: Breach with no note (the recorded cure is silently ignored).

(Main also accepts over-cures: a cure far larger than the shortfall. Typical drafting caps the Cure Amount at the amount needed, or for EBITDA cures excludes over-cure from other baskets; add a warning.)

## Market basis
LMA leveraged equity cure clauses: cure "may not be exercised in respect of consecutive Relevant Periods", "no more than [four/five] times over the life of the Facilities" and often "no more than [two] times in any four consecutive Relevant Periods"; the Cure Amount "shall not exceed the amount required to remedy" (anti over-cure). GCC deals commonly limit to 2 cures over the life with no consecutive cures.

## Proposed fix
Count only applied cures; per-covenant settings for consecutive ban, cures per rolling four quarters and over-cure cap; warn when a cure is recorded on a metric with no cure target.
