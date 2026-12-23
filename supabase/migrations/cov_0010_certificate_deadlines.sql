-- cov_0010: reporting deadlines for compliance certificates (feature log P14).
--
-- Facility agreements set how many days after each test date the compliance
-- certificate is due to the lender (often 45 days for quarters, 90 or 120 for
-- the year end). One optional column on cov.cov_facilities holds that term;
-- the app works out each due date and whether the certificate was approved
-- or sent. Existing RLS policies, grants and the audit trigger cover it.
-- Additive only. Down: supabase/rollback/cov_0010_down.sql.

alter table cov.cov_facilities
  add column if not exists cert_due_days integer
    check (cert_due_days is null or cert_due_days between 1 and 365);

comment on column cov.cov_facilities.cert_due_days is 'Days after each test date by which the compliance certificate is due to the lender, as the facility agreement sets. Null when not tracked.';
