# COV-03 (High): members can write certificate workflow fields and input provenance directly

Runnable SQL test (`test.sql`) against the real migrations on Postgres 16 (see ../RUN.md). On main 99cd76d it prints:
`GOLDEN FAIL COV-03: 2 draft certificate(s) carry submitted_/lender_ fields written by a member; the lender portal lists the unapproved 2026-09-30 draft; member recorded the owner as reviewer of figures the member typed; member typed figures stored with source=cfo_suite (evidence grade forged)`

| Step | Main today | Expected after fix |
|---|---|---|
| Member inserts draft with submitted_at + lender_status 'pending' | accepted (insert policy checks only status, reviewed_by, approved_by, prepared_by) | refused, or fields forced to null by a BEFORE INSERT trigger |
| Lender calls cov_lender_overview() | lists the unapproved draft (visibility = submitted_at is not null) | not listed (gate on status = 'approved' and kind = 'compliance' and submitted_at is not null) |
| Member inserts draft with lender_status 'accepted' | accepted: borrower screens show an acceptance that never happened | refused / nulled |
| Member inserts cov_financials with source 'cfo_suite', reviewed_by owner | accepted: evidence grade "Documented", owner shown as reviewer | refused / source and review fields set server-side |

Basis: segregation of duties and approval controls described in the README and feature log (F11, I08) as enforced in the database; COSO/ICFR expectation that a preparer cannot record another person's review or a delivery that did not happen.
