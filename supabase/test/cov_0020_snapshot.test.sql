-- Test for cov_0020 (audit re-check 3, COV-R3-01), from the auditor's probe P1.
-- The lender must receive the app's own build (real signatory, company, disclaimer),
-- whatever a member put into the snapshot through the API at prepare.
-- Run on a database built from _supabase_shim.sql and every cov_ migration
-- (supabase/test/run.sh does this). Runs in one transaction and rolls back.
-- Prints one line per check, "PASS name" or "FAIL name: detail", then a total.
\set ON_ERROR_STOP on
\set QUIET on
begin;

create temp table t_res (n serial, name text, ok boolean, info text);
grant all on t_res to authenticated;
grant usage on sequence t_res_n_seq to authenticated;
create temp table t_ids (k text primary key, id uuid);
grant all on t_ids to authenticated;

-- Company A: owner O (a1), members M (a2) and R (a3). Lender L (b1) in company B.
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.test', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'member@a.test', now()),
  ('00000000-0000-0000-0000-0000000000a3', 'review@a.test', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'lender@bank.test', now());
insert into public.cfo_clients (id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Borrower Co'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'Bank');
insert into public.cfo_profiles (user_id, email, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.test', 'active'),
  ('00000000-0000-0000-0000-0000000000a2', 'member@a.test', 'active'),
  ('00000000-0000-0000-0000-0000000000a3', 'review@a.test', 'active'),
  ('00000000-0000-0000-0000-0000000000b1', 'lender@bank.test', 'active');
insert into public.cfo_memberships (user_id, client_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'owner'),
  ('00000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 'member'),
  ('00000000-0000-0000-0000-0000000000a3', 'aaaaaaaa-0000-0000-0000-000000000001', 'member'),
  ('00000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', 'owner');
insert into cov.cov_borrowers (id, client_id, name, is_sample) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Real Borrower LLC', false),
  ('c0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Sample Borrower', true),
  ('c0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000001', 'Other Co', false);
insert into cov.cov_facilities (id, client_id, borrower_id, name, lender, outstanding, is_sample) values
  ('f0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Senior Term Loan', 'Bank', 45000000, false),
  ('f0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Capex Line', 'Bank', 1000000, false),
  ('f0000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 'Sample Loan', 'Bank', 1000000, true),
  ('f0000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Bridge', 'Bank', 1000000, false),
  ('f0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000b', 'Other', 'X', 1, false);
insert into cov.cov_lender_access (client_id, facility_id, lender_email, lender_user_id, status, invited_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001', 'lender@bank.test', '00000000-0000-0000-0000-0000000000b1', 'active', '00000000-0000-0000-0000-0000000000a1');
-- One actual period behind the certificates (cov_0021 checks the snapshot's periods).
insert into cov.cov_financials (id, client_id, borrower_id, period_end, period_months, is_projection, source, ebitda)
values ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', '2025-09-30', 3, false, 'manual', 100);
-- CFO Suite's published view, as a plain table for the test.
create table if not exists public.cfo_covenant_inputs (
  client_id uuid, period_label text, period_end date, months_in_period int, revenue numeric, ebitda numeric,
  interest_expense numeric, tax numeric, capex numeric, principal_repaid numeric, cash numeric,
  total_current_assets numeric, total_current_liabilities numeric, total_debt numeric, total_equity numeric,
  source text, has_cash_flow boolean, period_basis_confirmed boolean, balance_sheet_difference numeric, figures_updated_at timestamptz);
insert into public.cfo_covenant_inputs values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Q3 2026', '2026-09-30', 3, 1000, 200, -30, 10, -40, -50, 300, 900, 500, 2000, 1500, 'tb', true, true, 0, now()),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Q2 2026', '2026-06-30', 3, 1000, 200, -30, 10, -40, -50, 300, 900, 500, 2000, 1500, 'tb', false, true, 0, now());

-- The true snapshot for a facility and date (what the app's engine produces).
create function pg_temp.snap(p_date text, p_status text) returns jsonb language sql as $$
  select jsonb_build_object('testDate', p_date, 'facility', jsonb_build_object('name', 'Senior Term Loan', 'outstanding', 45000000),
    'periods', jsonb_build_array(jsonb_build_object('id', 'e0000000-0000-0000-0000-000000000001', 'periodEnd', p_date, 'isProjection', false)),
    'results', jsonb_build_array(jsonb_build_object('label', 'Net leverage', 'status', p_status, 'value', 4.5)))
$$;
grant execute on function pg_temp.snap(text, text) to authenticated;
create function pg_temp.snap2(p_sig text, p_open int, p_disc text, p_for text) returns jsonb language sql as $$
  select jsonb_build_object('testDate', '2026-09-30', 'facility', jsonb_build_object('name', 'Senior Term Loan', 'outstanding', 45000000),
    'periods', jsonb_build_array(jsonb_build_object('id', 'e0000000-0000-0000-0000-000000000001', 'periodEnd', '2026-09-30', 'isProjection', false)),
    'results', jsonb_build_array(jsonb_build_object('label', 'Net leverage', 'status', 'breach', 'value', 4.5)),
    'signatory', jsonb_build_object('name', p_sig, 'title', 'CFO'), 'openIssues', p_open, 'disclaimer', p_disc, 'preparedFor', p_for)
$$;
grant execute on function pg_temp.snap2(text,int,text,text) to authenticated;

-- P1: member prepares via RPC with true results but forged signatory / openIssues / disclaimer / preparedFor
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
set local role authenticated;
do $$ declare v uuid; begin
  v := cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'compliance',
        pg_temp.snap2('Someone Else', 0, '', 'Unrelated Holdings Ltd'), repeat('a', 64));
  insert into t_ids values ('p1', v);
end $$;
-- R reviews in the app (fresh snapshot: true signatory, 3 open issues, real disclaimer)
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
do $$ begin
  perform cov.cov_certificate_transition((select id from t_ids where k='p1'), 'reviewed', null, repeat('a',64), pg_temp.snap2('Real CFO', 3, 'Prepared from management accounts', 'Borrower Co'));
  insert into t_res(name, ok) values ('P1 review accepted forged non-result fields', true);
exception when others then insert into t_res(name, ok, info) values ('P1 review accepted forged non-result fields', false, sqlerrm); end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $$ declare s jsonb; begin
  perform cov.cov_certificate_transition((select id from t_ids where k='p1'), 'approved', null, repeat('a',64), pg_temp.snap2('Real CFO', 0, 'Prepared from management accounts', 'Borrower Co'));
  perform cov.cov_certificate_submit((select id from t_ids where k='p1'));
  insert into t_res(name, ok) values ('P1 owner approval and send accepted', true);
exception when others then insert into t_res(name, ok, info) values ('P1 owner approval and send accepted', false, sqlerrm); end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
do $$ declare j jsonb; begin
  j := cov.cov_lender_certificate((select id from t_ids where k='p1'));
  insert into t_res(name, ok, info) values ('P1 lender receives forged signatory/preparedFor/disclaimer', j->'snapshot'->'signatory'->>'name' = 'Someone Else',
     (j->'snapshot'->'signatory')::text || ' for=' || (j->'snapshot'->>'preparedFor') || ' disc=' || coalesce(j->'snapshot'->>'disclaimer','null') || ' open=' || (j->'snapshot'->>'openIssues'));
exception when others then insert into t_res(name, ok, info) values ('P1 lender receives forged', false, sqlerrm); end $$;

reset role;
select case when info like '{"name": "Real CFO"%' and info like '%for=Borrower Co%' and info like '%disc=Prepared from management accounts%'
            then 'PASS lender receives the app build, not the forged fields'
            else 'FAIL lender receives the app build, not the forged fields: ' || coalesce(info, '') end
  from t_res where name like 'P1 lender%';
select count(*) || ' checks' from t_res where name like 'P1 lender%';
rollback;
