-- Tests for cov_0018 (audit 23 Dec 2026: COV-02, COV-03, COV-04, COV-15).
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

-- ---------------------------------------------------------------------------
-- COV-03: certificates
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
set local role authenticated;
do $$
declare v uuid; r record;
begin
  begin
    insert into cov.cov_certificates (facility_id, test_date, status, snapshot, inputs_hash, prepared_by, submitted_at, lender_status)
    values ('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'draft', pg_temp.snap('2026-09-30', 'pass'), repeat('b', 64), auth.uid(), now(), 'pending');
    insert into t_res (name, ok, info) values ('member direct insert refused', false, 'insert accepted');
  exception when insufficient_privilege then insert into t_res (name, ok) values ('member direct insert refused', true); end;

  -- The member prepares a draft with a forged snapshot (every covenant "pass").
  v := cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'compliance', pg_temp.snap('2026-09-30', 'pass'), repeat('a', 64));
  insert into t_ids values ('forged', v);
  select * into r from cov.cov_certificates where id = v;
  insert into t_res (name, ok, info) values ('prepare sets workflow fields itself',
    r.status = 'draft' and r.prepared_by = auth.uid() and r.submitted_at is null and r.lender_status is null
      and r.reviewed_by is null and r.approved_by is null and r.kind = 'compliance' and r.client_id = 'aaaaaaaa-0000-0000-0000-000000000001',
    row_to_json(r)::text);

  begin
    perform cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000002', '2026-09-30', 'compliance', pg_temp.snap('2026-06-30', 'pass'), repeat('a', 64));
    insert into t_res (name, ok, info) values ('prepare refuses a snapshot for another date', false, 'accepted');
  exception when others then insert into t_res (name, ok, info) values ('prepare refuses a snapshot for another date', sqlstate = '22023', sqlerrm); end;
  begin
    perform cov.cov_certificate_prepare('f0000000-0000-0000-0000-00000000000b', '2026-09-30', 'compliance', pg_temp.snap('2026-09-30', 'pass'), repeat('a', 64));
    insert into t_res (name, ok, info) values ('prepare refuses another workspace''s facility', false, 'accepted');
  exception when others then insert into t_res (name, ok, info) values ('prepare refuses another workspace''s facility', sqlstate = '22023', sqlerrm); end;
  begin
    perform cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000002', '2026-09-30', 'compliance', pg_temp.snap('2026-09-30', 'pass'), 'not-a-hash');
    insert into t_res (name, ok, info) values ('prepare refuses a malformed fingerprint', false, 'accepted');
  exception when others then insert into t_res (name, ok, info) values ('prepare refuses a malformed fingerprint', sqlstate = '22023', sqlerrm); end;

  begin
    delete from cov.cov_certificates where id = v;
    insert into t_res (name, ok, info) values ('member direct delete refused', false, 'delete ran');
  exception when insufficient_privilege then insert into t_res (name, ok) values ('member direct delete refused', true); end;
end $$;

-- R reviews through the app: the app sends the true (fresh) snapshot, which differs.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
do $$
declare v uuid := (select id from t_ids where k = 'forged');
begin
  begin
    perform cov.cov_certificate_transition(v, 'reviewed', null, repeat('a', 64), pg_temp.snap('2026-09-30', 'breach'));
    insert into t_res (name, ok, info) values ('review refuses a snapshot that differs from a fresh calculation', false, 'reviewed');
  exception when others then insert into t_res (name, ok, info) values ('review refuses a snapshot that differs from a fresh calculation', sqlerrm like '%fresh calculation%', sqlerrm); end;
  begin
    perform cov.cov_certificate_transition(v, 'reviewed', null, repeat('a', 64), null);
    insert into t_res (name, ok, info) values ('review refuses without a fresh snapshot', false, 'reviewed');
  exception when others then insert into t_res (name, ok, info) values ('review refuses without a fresh snapshot', sqlerrm like '%fresh calculation%', sqlerrm); end;
  -- A colluding reviewer calls the API with the forged snapshot itself.
  perform cov.cov_certificate_transition(v, 'reviewed', null, repeat('a', 64), pg_temp.snap('2026-09-30', 'pass'));
  insert into t_res (name, ok) values ('colluding reviewer can mark reviewed via API (approval must catch it)', (select status = 'reviewed' from cov.cov_certificates where id = v));
end $$;

-- O approves in the app, which sends the true snapshot: refused.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $$
declare v uuid := (select id from t_ids where k = 'forged');
begin
  begin
    perform cov.cov_certificate_transition(v, 'approved', null, repeat('a', 64), pg_temp.snap('2026-09-30', 'breach'));
    insert into t_res (name, ok, info) values ('forged snapshot can''t be approved', false, 'approved');
  exception when others then insert into t_res (name, ok, info) values ('forged snapshot can''t be approved', sqlerrm like '%fresh calculation%', sqlerrm); end;
  perform cov.cov_certificate_transition(v, 'withdrawn', 'forged', null, null);
end $$;

-- Honest flow: M prepares, R reviews, O approves, all with the true snapshot.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $$ begin
  insert into t_ids values ('honest', cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'compliance', pg_temp.snap('2026-09-30', 'breach'), repeat('c', 64)));
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
do $$ begin
  perform cov.cov_certificate_transition((select id from t_ids where k = 'honest'), 'reviewed', null, repeat('c', 64), pg_temp.snap('2026-09-30', 'breach'));
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $$
declare v uuid := (select id from t_ids where k = 'honest');
begin
  -- Same content, keys in another order: jsonb compares by value.
  perform cov.cov_certificate_transition(v, 'approved', 'ok', repeat('c', 64),
    jsonb_build_object('results', jsonb_build_array(jsonb_build_object('value', 4.50, 'status', 'breach', 'label', 'Net leverage')),
                       'periods', jsonb_build_array(jsonb_build_object('isProjection', false, 'periodEnd', '2026-09-30', 'id', 'e0000000-0000-0000-0000-000000000001')),
                       'facility', jsonb_build_object('outstanding', 45000000, 'name', 'Senior Term Loan'),
                       'testDate', '2026-09-30', 'preparedFor', 'renamed company'));
  insert into t_res (name, ok) values ('honest certificate approved with a matching fresh snapshot', (select status = 'approved' and approved_by = auth.uid() from cov.cov_certificates where id = v));
end $$;

-- Lender gate: approved but not sent is not visible; a row with submitted_at
-- forced in (as before this migration) but never approved is not visible.
reset role;
insert into cov.cov_certificates (id, client_id, facility_id, test_date, status, snapshot, inputs_hash, prepared_by, submitted_at, lender_status)
values ('e0000000-0000-0000-0000-0000000000ff', 'aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001', '2026-12-31', 'draft',
        pg_temp.snap('2026-12-31', 'pass'), repeat('d', 64), '00000000-0000-0000-0000-0000000000a2', now(), 'pending');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
set local role authenticated;
do $$
declare o text;
begin
  o := cov.cov_lender_overview()::text;
  insert into t_res (name, ok, info) values ('lender does not see an approved certificate before it is sent', o not like '%2026-09-30%', o);
  insert into t_res (name, ok, info) values ('lender does not see an unapproved row with submitted_at set', o not like '%2026-12-31%', o);
  begin
    perform cov.cov_lender_certificate('e0000000-0000-0000-0000-0000000000ff');
    insert into t_res (name, ok, info) values ('lender_certificate refuses an unapproved row', false, 'returned');
  exception when others then insert into t_res (name, ok) values ('lender_certificate refuses an unapproved row', sqlstate = '42501'); end;
  begin
    perform cov.cov_lender_decide('e0000000-0000-0000-0000-0000000000ff', 'accepted', null);
    insert into t_res (name, ok, info) values ('lender_decide refuses an unapproved row', false, 'decided');
  exception when others then insert into t_res (name, ok) values ('lender_decide refuses an unapproved row', sqlstate = '42501'); end;
  begin
    perform cov.cov_certificate_message('e0000000-0000-0000-0000-0000000000ff', 'hello');
    insert into t_res (name, ok, info) values ('lender message refuses an unapproved row', false, 'sent');
  exception when others then insert into t_res (name, ok) values ('lender message refuses an unapproved row', sqlstate = '42501'); end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $$ begin perform cov.cov_certificate_submit((select id from t_ids where k = 'honest')); end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
do $$
declare o text;
begin
  o := cov.cov_lender_overview()::text;
  insert into t_res (name, ok, info) values ('lender sees the approved certificate once sent', o like '%2026-09-30%', o);
  perform cov.cov_lender_decide((select id from t_ids where k = 'honest'), 'accepted', null);
  insert into t_res (name, ok) values ('lender can accept the approved, sent certificate', (cov.cov_lender_certificate((select id from t_ids where k = 'honest')) ->> 'lender_status') = 'accepted');
end $$;

-- Draft deletion: preparer, owner or admin only; never a non-draft.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $$ begin
  insert into t_ids values ('draft2', cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000002', '2026-09-30', 'compliance', pg_temp.snap('2026-09-30', 'pass'), repeat('e', 64)));
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
do $$ begin
  begin
    perform cov.cov_certificate_delete_draft((select id from t_ids where k = 'draft2'));
    insert into t_res (name, ok, info) values ('another member can''t delete someone else''s draft', false, 'deleted');
  exception when others then insert into t_res (name, ok) values ('another member can''t delete someone else''s draft', sqlstate = '42501'); end;
  insert into t_res (name, ok) values ('delete_draft returns false for an approved certificate', cov.cov_certificate_delete_draft((select id from t_ids where k = 'honest')) = false);
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $$ begin
  insert into t_res (name, ok) values ('preparer deletes own draft', cov.cov_certificate_delete_draft((select id from t_ids where k = 'draft2')));
  -- A forward certificate replaces the earlier forward draft for the same date.
  perform cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000002', '2027-03-31', 'forecast', pg_temp.snap('2027-03-31', 'pass'), repeat('f', 64));
  perform cov.cov_certificate_prepare('f0000000-0000-0000-0000-000000000002', '2027-03-31', 'forecast', pg_temp.snap('2027-03-31', 'watch'), repeat('f', 64));
  insert into t_res (name, ok) values ('a new forward certificate replaces the earlier forward draft',
    (select count(*) = 1 from cov.cov_certificates where facility_id = 'f0000000-0000-0000-0000-000000000002' and kind = 'forecast'));
end $$;

-- ---------------------------------------------------------------------------
-- COV-03: financial inputs
-- ---------------------------------------------------------------------------
do $$
declare r record; v uuid;
begin
  insert into cov.cov_financials (borrower_id, period_end, period_months, ebitda, source, reviewed_by, reviewed_at, review_note, created_by)
  values ('c0000000-0000-0000-0000-000000000001', '2026-03-31', 3, 100, 'manual', '00000000-0000-0000-0000-0000000000a1', now(), 'fake', '00000000-0000-0000-0000-0000000000a1')
  returning id into v;
  insert into t_ids values ('fin', v);
  select * into r from cov.cov_financials where id = v;
  insert into t_res (name, ok, info) values ('member can''t record a reviewer on insert', r.reviewed_by is null and r.reviewed_at is null and r.review_note is null, row_to_json(r)::text);
  insert into t_res (name, ok, info) values ('created_by is the caller', r.created_by = auth.uid(), r.created_by::text);

  update cov.cov_financials set reviewed_by = '00000000-0000-0000-0000-0000000000a1', reviewed_at = now() where id = v;
  insert into t_res (name, ok) values ('member can''t set a reviewer by update', (select reviewed_by is null from cov.cov_financials where id = v));

  perform cov.cov_financials_review(v, 'checked to the management accounts');
  insert into t_res (name, ok) values ('review through the function records the caller', (select reviewed_by = auth.uid() and review_note like 'checked%' from cov.cov_financials where id = v));

  update cov.cov_financials set issues = '[{"code":"cfo_no_cash_flow","severity":"warning","message":"x"}]' where id = v;
  update cov.cov_financials set issues = '[]', reviewed_by = null where id = v;
  insert into t_res (name, ok) values ('flags and review can''t be changed without changing the figures',
    (select issues = '[{"code":"cfo_no_cash_flow","severity":"warning","message":"x"}]'::jsonb is false and issues = '[]'::jsonb and reviewed_by = auth.uid() from cov.cov_financials where id = v));

  update cov.cov_financials set ebitda = 120 where id = v;
  insert into t_res (name, ok) values ('changing a figure clears the review', (select reviewed_by is null from cov.cov_financials where id = v));

  begin
    perform cov.cov_financials_review(v, 'x');
    insert into t_res (name, ok, info) values ('review needs a note', false, 'accepted');
  exception when others then insert into t_res (name, ok) values ('review needs a note', sqlstate = '22023'); end;

  begin
    insert into cov.cov_financials (borrower_id, period_end, period_months, ebitda, source) values ('c0000000-0000-0000-0000-000000000001', '2025-12-31', 3, 100, 'sample');
    insert into t_res (name, ok, info) values ('sample figures refused under a real borrower', false, 'accepted');
  exception when others then insert into t_res (name, ok) values ('sample figures refused under a real borrower', sqlstate = '42501'); end;

  insert into cov.cov_financials (borrower_id, period_end, period_months, ebitda, source, reviewed_by, reviewed_at, review_note)
  values ('c0000000-0000-0000-0000-000000000002', '2025-12-31', 3, 100, 'sample', '00000000-0000-0000-0000-0000000000a1', now(), 'Sample data') returning id into v;
  insert into t_res (name, ok) values ('sample loader''s reviewed sample figures are recorded as the caller''s review', (select reviewed_by = auth.uid() from cov.cov_financials where id = v));

  -- CFO Suite provenance.
  begin
    insert into cov.cov_financials (borrower_id, period_end, period_months, ebitda, total_debt, source, issues)
    values ('c0000000-0000-0000-0000-000000000001', '2026-09-30', 3, 999, 1, 'cfo_suite', '[]');
    insert into t_res (name, ok, info) values ('typed figures can''t be stored as CFO Suite figures', false, 'accepted');
  exception when others then insert into t_res (name, ok, info) values ('typed figures can''t be stored as CFO Suite figures', sqlstate = '42501', sqlerrm); end;
  begin
    insert into cov.cov_financials (borrower_id, period_end, period_months, ebitda, source, issues)
    values ('c0000000-0000-0000-0000-000000000001', '2026-03-31', 6, 100, 'cfo_suite', '[]');
    insert into t_res (name, ok, info) values ('CFO Suite figures need a CFO Suite period', false, 'accepted');
  exception when others then insert into t_res (name, ok) values ('CFO Suite figures need a CFO Suite period', sqlstate = '42501'); end;
  insert into cov.cov_financials (borrower_id, period_end, period_months, revenue, ebitda, interest_expense, taxes_paid, capex, scheduled_principal, cash, total_debt, current_assets, current_liabilities, total_equity, source, issues)
  values ('c0000000-0000-0000-0000-000000000001', '2026-09-30', 3, 1000, 200, 30, 10, 40, 50, 300, 2000, 900, 500, 1500, 'cfo_suite', '[]') returning id into v;
  insert into t_res (name, ok) values ('genuine CFO Suite figures are stored', v is not null);
  begin
    update cov.cov_financials set ebitda = 260 where id = v;
    insert into t_res (name, ok, info) values ('a CFO Suite period can''t be edited while still labelled CFO Suite', false, 'accepted');
  exception when others then insert into t_res (name, ok) values ('a CFO Suite period can''t be edited while still labelled CFO Suite', sqlstate = '42501'); end;
  update cov.cov_financials set ebitda = 260, source = 'manual' where id = v;
  insert into t_res (name, ok) values ('an edited CFO Suite period becomes the member''s own figures', (select source = 'manual' from cov.cov_financials where id = v));
  begin
    insert into cov.cov_financials (borrower_id, period_end, period_months, revenue, ebitda, interest_expense, taxes_paid, cash, total_debt, current_assets, current_liabilities, total_equity, source, issues)
    values ('c0000000-0000-0000-0000-000000000001', '2026-06-30', 3, 1000, 200, 30, 10, 300, 2000, 900, 500, 1500, 'cfo_suite', '[]');
    insert into t_res (name, ok, info) values ('CFO Suite figures must carry CFO Suite''s warnings', false, 'accepted');
  exception when others then insert into t_res (name, ok, info) values ('CFO Suite figures must carry CFO Suite''s warnings', sqlerrm like '%cfo_no_cash_flow%', sqlerrm); end;
  insert into cov.cov_financials (borrower_id, period_end, period_months, revenue, ebitda, interest_expense, taxes_paid, cash, total_debt, current_assets, current_liabilities, total_equity, source, issues)
  values ('c0000000-0000-0000-0000-000000000001', '2026-06-30', 3, 1000, 200, 30, 10, 300, 2000, 900, 500, 1500, 'cfo_suite', '[{"code":"cfo_no_cash_flow","severity":"warning","message":"m"}]');
  insert into t_res (name, ok) values ('CFO Suite figures with their warnings are stored', true);
end $$;

-- Books kept in another currency: figures must be the converted amounts.
reset role;
update public.cfo_clients set books_currency = 'PKR' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into public.platform_fx_rates values ('2026-12-01', '{"PKR": 280}', 'test');
delete from cov.cov_financials where period_end = '2026-09-30';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
set local role authenticated;
do $$ begin
  begin
    insert into cov.cov_financials (borrower_id, period_end, period_months, revenue, ebitda, interest_expense, taxes_paid, capex, scheduled_principal, cash, total_debt, current_assets, current_liabilities, total_equity, source, issues)
    values ('c0000000-0000-0000-0000-000000000001', '2026-09-30', 3, 1000, 200, 30, 10, 40, 50, 300, 2000, 900, 500, 1500, 'cfo_suite', '[{"code":"cfo_currency_converted"}]');
    insert into t_res (name, ok, info) values ('unconverted amounts refused when books are in another currency', false, 'accepted');
  exception when others then insert into t_res (name, ok) values ('unconverted amounts refused when books are in another currency', sqlstate = '42501'); end;
  insert into cov.cov_financials (borrower_id, period_end, period_months, revenue, ebitda, interest_expense, taxes_paid, capex, scheduled_principal, cash, total_debt, current_assets, current_liabilities, total_equity, source, issues)
  values ('c0000000-0000-0000-0000-000000000001', '2026-09-30', 3, 3.57, 0.71, 0.11, 0.04, 0.14, 0.18, 1.07, 7.14, 3.21, 1.79, 5.36, 'cfo_suite', '[{"code":"cfo_currency_converted"}]');
  insert into t_res (name, ok) values ('converted CFO Suite amounts are stored', true);
end $$;

-- ---------------------------------------------------------------------------
-- COV-04 / COV-15: sample flag and protected deletes
-- ---------------------------------------------------------------------------
do $$
declare n int;
begin
  begin
    update cov.cov_borrowers set is_sample = true where id = 'c0000000-0000-0000-0000-000000000001';
    insert into t_res (name, ok, info) values ('member can''t mark a real borrower as sample', false, 'accepted');
  exception when others then insert into t_res (name, ok) values ('member can''t mark a real borrower as sample', sqlstate = '42501'); end;
  begin
    update cov.cov_facilities set is_sample = true where id = 'f0000000-0000-0000-0000-000000000001';
    insert into t_res (name, ok, info) values ('member can''t mark a real facility as sample', false, 'accepted');
  exception when others then insert into t_res (name, ok) values ('member can''t mark a real facility as sample', sqlstate = '42501'); end;
  update cov.cov_borrowers set name = 'Real Borrower Ltd' where id = 'c0000000-0000-0000-0000-000000000001';
  insert into t_res (name, ok) values ('other borrower edits still work for members', (select name = 'Real Borrower Ltd' from cov.cov_borrowers where id = 'c0000000-0000-0000-0000-000000000001'));
  -- Move a real facility under the sample borrower, then delete the sample borrower.
  -- (cov_0021 already refuses the move; either refusal closes the path.)
  begin
    update cov.cov_facilities set borrower_id = 'c0000000-0000-0000-0000-000000000002' where id = 'f0000000-0000-0000-0000-000000000004';
    delete from cov.cov_borrowers where id = 'c0000000-0000-0000-0000-000000000002';
    insert into t_res (name, ok, info) values ('member can''t cascade-delete a real facility through a sample borrower', false, 'deleted');
  exception when others then insert into t_res (name, ok, info) values ('member can''t cascade-delete a real facility through a sample borrower', sqlstate = '42501', sqlerrm); end;
  update cov.cov_facilities set borrower_id = 'c0000000-0000-0000-0000-000000000001' where id = 'f0000000-0000-0000-0000-000000000004';
  delete from cov.cov_facilities where id = 'f0000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  insert into t_res (name, ok) values ('member direct delete of a real facility removes nothing', n = 0);
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $$ begin
  begin
    update cov.cov_borrowers set is_sample = true where id = 'c0000000-0000-0000-0000-000000000001';
    insert into t_res (name, ok, info) values ('owner can''t change the sample flag either', false, 'accepted');
  exception when others then insert into t_res (name, ok) values ('owner can''t change the sample flag either', sqlstate = '42501'); end;
  begin
    delete from cov.cov_facilities where id = 'f0000000-0000-0000-0000-000000000001';
    insert into t_res (name, ok, info) values ('owner can''t delete a facility with approved certificates', false, 'deleted');
  exception when others then insert into t_res (name, ok, info) values ('owner can''t delete a facility with approved certificates', sqlerrm like '%part of the record%', sqlerrm); end;
  begin
    delete from cov.cov_borrowers where id = 'c0000000-0000-0000-0000-000000000001';
    insert into t_res (name, ok, info) values ('owner can''t delete a borrower whose facility has approved certificates', false, 'deleted');
  exception when others then insert into t_res (name, ok) values ('owner can''t delete a borrower whose facility has approved certificates', sqlerrm like '%part of the record%'); end;
  delete from cov.cov_facilities where id = 'f0000000-0000-0000-0000-000000000004';
  insert into t_res (name, ok) values ('owner can delete a facility with no approved certificates', not exists (select 1 from cov.cov_facilities where id = 'f0000000-0000-0000-0000-000000000004'));
end $$;

-- Sample data with an approved sample certificate can still be removed, by the
-- owner or an admin (cov_0021: a member is refused).
reset role;
insert into cov.cov_certificates (client_id, facility_id, test_date, status, snapshot, inputs_hash, prepared_by, approved_by, approved_at)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000003', '2026-06-30', 'approved', pg_temp.snap('2026-06-30', 'pass'), repeat('9', 64),
        '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1', now());
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
set local role authenticated;
do $$ begin
  begin
    delete from cov.cov_borrowers where is_sample;
    insert into t_res (name, ok, info) values ('a member can''t remove sample data holding an approved certificate', false, 'deleted');
  exception when others then insert into t_res (name, ok, info) values ('a member can''t remove sample data holding an approved certificate', sqlstate = '42501', sqlerrm); end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $$ begin
  delete from cov.cov_borrowers where is_sample;
  insert into t_res (name, ok) values ('the owner can remove sample data (with an approved sample certificate)', not exists (select 1 from cov.cov_facilities where id = 'f0000000-0000-0000-0000-000000000003'));
end $$;

-- ---------------------------------------------------------------------------
-- COV-02: cure type
-- ---------------------------------------------------------------------------
do $$
declare v uuid;
begin
  insert into cov.cov_covenants (facility_id, metric, operator, threshold, first_test_date)
  values ('f0000000-0000-0000-0000-000000000002', 'net_leverage', 'max', 4, '2026-03-31') returning id into v;
  insert into t_res (name, ok) values ('cure type defaults to deemed EBITDA', (select cure_type = 'ebitda' from cov.cov_covenants where id = v));
  update cov.cov_covenants set cure_type = 'debt' where id = v;
  begin
    update cov.cov_covenants set cure_type = 'cash' where id = v;
    insert into t_res (name, ok, info) values ('only known cure types are accepted', false, 'accepted');
  exception when check_violation then insert into t_res (name, ok) values ('only known cure types are accepted', true); end;
end $$;

reset role;
select case when ok then 'PASS ' || name else 'FAIL ' || name || coalesce(': ' || info, '') end as result from t_res order by n;
select format('%s passed, %s failed', count(*) filter (where ok), count(*) filter (where not ok)) as total from t_res;
rollback;
