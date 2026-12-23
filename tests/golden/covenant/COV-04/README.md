# COV-04 (High): member deletes real data by first marking it as sample

On main 99cd76d: `GOLDEN FAIL COV-04: member deleted a real borrower after setting is_sample=true; the approved 2026-06-30 compliance certificate was destroyed by the cascade; lender access rows were destroyed by the cascade`. The direct delete (guard) is correctly refused today (0 rows), which is why the flag flip is the bypass.

Expected after fix: is_sample immutable after insert for API roles (trigger), or the sample exception based on rows created by the sample loader function only; facilities with approved/submitted certificates cannot be deleted (also COV-15).

Basis: record-retention expectation for delivered compliance certificates (the lender's copy disappears with the cascade); the owner/admin-only delete control introduced in the v1.0 audit.
