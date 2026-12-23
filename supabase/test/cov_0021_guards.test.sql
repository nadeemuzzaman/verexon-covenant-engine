-- Tests for cov_0021 (audit re-check 3, COV-R3-02), from the auditor's probes P2-P4
-- (recheck/covenant-recheck-3-tests/r3-security-probes.sql). Each probe was a gap
-- before this migration; every line below must print PASS after it.
-- Run on a database built from _supabase_shim.sql and every cov_ migration
-- (supabase/test/run.sh does this). Runs in one transaction and rolls back.
\set ON_ERROR_STOP on
\set QUIET on
begin;

create temp table t_res (n serial, name text, ok boolean, info text);
grant all on t_res to authenticated;
grant usage on sequence t_res_n_seq to authenticated;

-- Company A: owner O (a1), member M (a2). Lender L (b1).
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.test', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'member@a.test', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'lender@bank.test', now());
insert into public.cfo_clients (id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Borrower Co');
insert into public.cfo_profiles (user_id, email, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.test', 'active'),
  ('00000000-0000-0000-0000-0000000000a2', 'member@a.test', 'active');
insert into public.cfo_memberships (user_id, client_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'owner'),
  ('00000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 'member');
insert into cov.cov_borrowers (id, client_id, name, is_sample) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Real Borrower LLC', false),
  ('c0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Sample Borrower', true),
  ('c0000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'Second Borrower', false);
insert into cov.cov_facilities (id, client_id, borrower_id, name, lender, outstanding, is_sample) values
  ('f0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Senior Term Loan', 'Bank', 45000000, false),
  ('f0000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 'Sample Loan A', 'Bank', 1000000, true),
  ('f0000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 'Sample Loan B', 'Bank', 1000000, true);
insert into cov.cov_financials (id, client_id, borrower_id, period_end, period_months, is_projection, source, ebitda) values
  ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', '2026-09-30', 3, false, 'manual', 100),
  ('e0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', '2026-12-31', 3, true, 'manual', 100),
  ('e0000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000003', '2026-09-30', 3, false, 'manual', 100);
-- Sample Loan A: certificate approved and sent to a lender; Sample Loan B: approved only.
insert into cov.cov_certificates (client_id, facility_id, test_date, kind, status, snapshot, inputs_hash, prepared_by, approved_by, approved_at, submitted_at, submitted_by, lender_status) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000003', '2026-06-30', 'compliance', 'approved', '{"testDate":"2026-06-30","results":[]}', repeat('1', 64),
   '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1', now(), now(), '00000000-0000-0000-0000-0000000000a1', 'pending'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000004', '2026-06-30', 'compliance', 'approved', '{"testDate":"2026-06-30","results":[]}', repeat('2', 64),
   '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1', now(), null, null, null);

-- Snapshot built from period ids and result fields.
create function pg_temp.snap(p_period text, p_proj boolean, p_status text, p_projected boolean) returns jsonb language sql as $$
  select jsonb_build_object('testDate', '2026-09-30', 'facility', jsonb_build_object('name', 'Senior Term Loan'),
    'periods', jsonb_build_array(jsonb_build_object('id', p_period, 'periodEnd', '2026-09-30', 'isProjection', p_proj)),
    'results', jsonb_build_array(jsonb_build_object('label', 'Net leverage', 'status', p_status, 'projected', p_projected, 'value', 4.5)))
$$;
grant execute on function pg_temp.snap(text, boolean, text, boolean) to authenticated;
create function pg_temp.check(p_name text, p_sql text, p_expect_error text) returns void language plpgsql as $$
begin
  execute p_sql;
  insert into t_res (name, ok, info) values (p_name, p_expect_error is null, 'accepted');
exception when others then
  insert into t_res (name, ok, info) values (p_name, p_expect_error is not null and sqlerrm like p_expect_error, sqlerrm);
end $$;
grant execute on function pg_temp.check(text, text, text) to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);

-- P2: sample flag follows the borrower at insert
select pg_temp.check('P2 member''s facility flagged sample under a real borrower is stored as real',
  $q$insert into cov.cov_facilities (id, client_id, borrower_id, name, lender, outstanding, is_sample)
     values ('f0000000-0000-0000-0000-0000000000f9', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Working Capital Line', 'Bank', 5000000, true)$q$, null);
insert into t_res (name, ok) select 'P2 stored is_sample is false', not is_sample from cov.cov_facilities where id = 'f0000000-0000-0000-0000-0000000000f9';
select pg_temp.check('P2 facility under a sample borrower is stored as sample',
  $q$insert into cov.cov_facilities (id, client_id, borrower_id, name, lender, outstanding, is_sample)
     values ('f0000000-0000-0000-0000-0000000000f8', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 'Sample Line', 'Bank', 1, false)$q$, null);
insert into t_res (name, ok) select 'P2 stored is_sample is true', is_sample from cov.cov_facilities where id = 'f0000000-0000-0000-0000-0000000000f8';
select pg_temp.check('P2 a sample facility can''t move to a real borrower',
  $q$update cov.cov_facilities set borrower_id = 'c0000000-0000-0000-0000-000000000001' where id = 'f0000000-0000-0000-0000-0000000000f8'$q$, '%stays with sample borrowers%');
select pg_temp.check('P2 a real facility can move to another real borrower',
  $q$update cov.cov_facilities set borrower_id = 'c0000000-0000-0000-0000-000000000003' where id = 'f0000000-0000-0000-0000-0000000000f9'$q$, null);
select pg_temp.check('P2 a real facility can''t move to a sample borrower',
  $q$update cov.cov_facilities set borrower_id = 'c0000000-0000-0000-0000-000000000002' where id = 'f0000000-0000-0000-0000-0000000000f9'$q$, '%stays with sample borrowers%');
delete from cov.cov_facilities where id = 'f0000000-0000-0000-0000-0000000000f9';
insert into t_res (name, ok) select 'P2 member can''t delete that (real) facility', exists (select 1 from cov.cov_facilities where id = 'f0000000-0000-0000-0000-0000000000f9');
select pg_temp.check('P2 member can''t delete a sample facility holding an approved certificate',
  $q$delete from cov.cov_facilities where id = 'f0000000-0000-0000-0000-000000000004'$q$, '%approved certificate%');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select pg_temp.check('P2 owner can''t delete a sample facility whose certificate was sent to a lender',
  $q$delete from cov.cov_facilities where id = 'f0000000-0000-0000-0000-000000000003'$q$, '%sent to a lender%');
select pg_temp.check('P2 owner can delete a sample facility with an approved (unsent) certificate',
  $q$delete from cov.cov_facilities where id = 'f0000000-0000-0000-0000-000000000004'$q$, null);
select pg_temp.check('P2 a sample facility with no certificates still clears for a member',
  $q$select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true); delete from cov.cov_facilities where id = 'f0000000-0000-0000-0000-0000000000f8'$q$, null);
insert into t_res (name, ok) select 'P2 that sample facility is gone', not exists (select 1 from cov.cov_facilities where id = 'f0000000-0000-0000-0000-0000000000f8');

-- P3: "uploaded file" figures need the file fingerprint
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
select pg_temp.check('P3 typed figures can''t be stored as an uploaded file',
  $q$insert into cov.cov_financials (client_id, borrower_id, period_end, period_months, is_projection, source, ebitda, total_debt)
     values ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', '2026-03-31', 3, false, 'upload', 999, 1)$q$, '%must come from the import%');
select pg_temp.check('P3 a malformed fingerprint is refused',
  $q$insert into cov.cov_financials (client_id, borrower_id, period_end, period_months, is_projection, source, ebitda, source_sha256)
     values ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', '2026-03-31', 3, false, 'upload', 999, 'abc')$q$, '%must come from the import%');
select pg_temp.check('P3 figures from the import (with the file''s SHA-256) are stored',
  $q$insert into cov.cov_financials (id, client_id, borrower_id, period_end, period_months, is_projection, source, ebitda, source_sha256)
     values ('e0000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', '2026-03-31', 3, false, 'upload', 120, repeat('ab', 32))$q$, null);
select pg_temp.check('P3 changing uploaded figures without a new file is refused',
  $q$update cov.cov_financials set ebitda = 999 where id = 'e0000000-0000-0000-0000-0000000000a1'$q$, '%upload the corrected file%');
select pg_temp.check('P3 a corrected file (new fingerprint) can replace them',
  $q$update cov.cov_financials set ebitda = 130, source_sha256 = repeat('cd', 32) where id = 'e0000000-0000-0000-0000-0000000000a1'$q$, null);
select pg_temp.check('P3 a note-only change keeps the fingerprint',
  $q$update cov.cov_financials set source_sha256 = repeat('ef', 32) where id = 'e0000000-0000-0000-0000-0000000000a1'$q$, null);
insert into t_res (name, ok, info) select 'P3 fingerprint unchanged when the figures did not change', source_sha256 = repeat('cd', 32), source_sha256 from cov.cov_financials where id = 'e0000000-0000-0000-0000-0000000000a1';
select pg_temp.check('P3 entering the figures as your own clears the fingerprint',
  $q$update cov.cov_financials set source = 'manual', ebitda = 140 where id = 'e0000000-0000-0000-0000-0000000000a1'$q$, null);
insert into t_res (name, ok) select 'P3 own figures carry no fingerprint', source_sha256 is null from cov.cov_financials where id = 'e0000000-0000-0000-0000-0000000000a1';

-- P4: compliance certificates on actual, calculable figures only (prepare)
select pg_temp.check('P4 prepare refuses a projected period',
  $q$select cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'compliance', pg_temp.snap('e0000000-0000-0000-0000-000000000001', true, 'pass', false), repeat('d', 64))$q$, '%actual figures%');
select pg_temp.check('P4 prepare refuses a result that can''t be calculated',
  $q$select cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'compliance', pg_temp.snap('e0000000-0000-0000-0000-000000000001', false, 'not_available', false), repeat('d', 64))$q$, '%can''t be calculated%');
select pg_temp.check('P4 prepare refuses an upcoming result',
  $q$select cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'compliance', pg_temp.snap('e0000000-0000-0000-0000-000000000001', false, 'upcoming', false), repeat('d', 64))$q$, '%can''t be calculated%');
select pg_temp.check('P4 prepare refuses a result marked projected',
  $q$select cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'compliance', pg_temp.snap('e0000000-0000-0000-0000-000000000001', false, 'pass', true), repeat('d', 64))$q$, '%projected%');
select pg_temp.check('P4 prepare refuses a period stored as a projection though the snapshot says actual',
  $q$select cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'compliance', pg_temp.snap('e0000000-0000-0000-0000-000000000002', false, 'pass', false), repeat('d', 64))$q$, '%actual figures%');
select pg_temp.check('P4 prepare refuses another borrower''s period',
  $q$select cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'compliance', pg_temp.snap('e0000000-0000-0000-0000-000000000003', false, 'pass', false), repeat('d', 64))$q$, '%actual figures%');
select pg_temp.check('P4 prepare refuses a period that isn''t stored',
  $q$select cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'compliance', pg_temp.snap('p9', false, 'pass', false), repeat('d', 64))$q$, '%actual figures%');
select pg_temp.check('P4 prepare refuses a certificate with no results',
  $q$select cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'compliance', jsonb_build_object('testDate', '2026-09-30', 'results', '[]'::jsonb, 'periods', '[]'::jsonb), repeat('d', 64))$q$, '%at least one covenant%');
select pg_temp.check('P4 a forward certificate on projections is still prepared',
  $q$select cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'forecast', pg_temp.snap('e0000000-0000-0000-0000-000000000002', true, 'pass', true), repeat('d', 64))$q$, null);
select pg_temp.check('P4 an honest compliance certificate is prepared',
  $q$select cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'compliance', pg_temp.snap('e0000000-0000-0000-0000-000000000001', false, 'breach', false), repeat('d', 64))$q$, null);

-- P4 at review and approval: a stored snapshot that rests on projections (prepared
-- before cov_0021) can't be reviewed or approved, even with a matching fresh build.
reset role;
insert into cov.cov_certificates (id, client_id, facility_id, test_date, kind, status, snapshot, inputs_hash, prepared_by, prepared_at, reviewed_by, reviewed_at) values
  ('d0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001', '2026-12-31', 'compliance', 'draft',
   pg_temp.snap('e0000000-0000-0000-0000-000000000002', true, 'pass', true) || '{"testDate":"2026-12-31"}', repeat('e', 64), '00000000-0000-0000-0000-0000000000a1', now(), null, null),
  ('d0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001', '2026-06-30', 'compliance', 'reviewed',
   pg_temp.snap('e0000000-0000-0000-0000-000000000001', false, 'not_available', false) || '{"testDate":"2026-06-30"}', repeat('e', 64), '00000000-0000-0000-0000-0000000000a2', now(), '00000000-0000-0000-0000-0000000000a2', now());
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
select pg_temp.check('P4 review refuses a certificate on projected figures',
  $q$select cov.cov_certificate_transition('d0000000-0000-0000-0000-000000000001', 'reviewed', null, repeat('e', 64), pg_temp.snap('e0000000-0000-0000-0000-000000000002', true, 'pass', true) || '{"testDate":"2026-12-31"}')$q$, '%actual figures%');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select pg_temp.check('P4 approval refuses a certificate with a result that can''t be calculated',
  $q$select cov.cov_certificate_transition('d0000000-0000-0000-0000-000000000002', 'approved', null, repeat('e', 64), pg_temp.snap('e0000000-0000-0000-0000-000000000001', false, 'not_available', false) || '{"testDate":"2026-06-30"}')$q$, '%can''t be calculated%');

reset role;
select case when ok then 'PASS ' || name else 'FAIL ' || name || ': ' || coalesce(info, '') end from t_res order by n;
select count(*) filter (where ok) || ' passed, ' || count(*) filter (where not ok) || ' failed' from t_res;
rollback;
