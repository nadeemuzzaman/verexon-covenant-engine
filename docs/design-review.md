# Design review: Covenant Engine against spec 13.1

Reviewed 20 Dec 2026 on the local build with synthetic data, at 1440px and 820px (iPad portrait), in the dark and light themes. Screens checked: sign-in, sign-up, forgot password, overview, test calendar, compliance certificates (list and document), forward headroom, shared with me, facilities (list, detail, new), financial inputs (list, detail, new), borrowers, activity, settings, definitions and help.

Automated sweep: no screen scrolls sideways at either width in either theme, and no page raised a client-side error.

| 13.1 criterion | Result | Notes |
|---|---|---|
| 1. Action titles | Met | Overview chart titles are worked out from the data (`src/lib/covenants/chart-titles.ts`), for example "2 covenants are inside the 15% watch buffer; the tightest is Leverage at 10%". Facility cards state the EBITDA fall that would cause a breach. |
| 2. One idea per view | Met | One main chart per page; supporting tables below. |
| 3. Restraint | Met | One gold accent, one surface, tables without muted header rows, gold bar only for the active or hovered row. |
| 4. Sourced and traceable | Met | Each result shows its calculation, agreement wording and inputs; every change is in the activity log. |
| 5. Comparison present | Met | Results always shown against the threshold in force and as headroom; KPI tiles carry a status. |
| 6. Annotations explain the move | Met | Trend charts label the latest value, shade the breach zone and draw the threshold as a step line. |
| 7. Print-perfect | Met | Certificates render as a light EB Garamond document in both themes and when printed. |
| 8. Beyond decks | Met | "View as table" on every chart; review status on every certificate; projections redraw by scenario. Every figure read from the inputs opens to its source periods (added 21 Dec 2026). |

Tablet fixes made in this review: the financial-input and forward-headroom forms use two or three columns on tablet instead of four squeezed ones. The settings section tabs scroll sideways on tablet, which is intended.
