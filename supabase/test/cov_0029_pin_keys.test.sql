-- Tests for cov_0029 (PLAT-F11-01 class check): a signed-in user can't move a row to
-- another company, change its id, or rewrite who created it; normal edits still work.
\set ON_ERROR_STOP on
\set QUIET on
begin;
create temp table t_res (n serial, name text, ok boolean, info text);
grant all on t_res to authenticated;
grant usage on sequence t_res_n_seq to authenticated;
create function pg_temp.check(p_name text, p_sql text, p_expect_error text) returns void language plpgsql as $$
begin
  execute p_sql;
  insert into t_res (name, ok, info) values (p_name, p_expect_error is null, 'accepted');
exception when others then
  insert into t_res (name, ok, info) values (p_name, p_expect_error is not null and sqlerrm like p_expect_error, sqlerrm);
end $$;
grant execute on function pg_temp.check(text, text, text) to authenticated;

-- Owner O (a1) of company A, also an owner in company B. Member M (a2) of A.
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.test', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'member@a.test', now());
insert into public.cfo_clients (id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Company A'), ('bbbbbbbb-0000-0000-0000-000000000001', 'Company B');
insert into public.cfo_profiles (user_id, email, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.test', 'active'), ('00000000-0000-0000-0000-0000000000a2', 'member@a.test', 'active');
insert into public.cfo_memberships (user_id, client_id, role, created_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'owner', now() - interval '1 day'),
  ('00000000-0000-0000-0000-0000000000a1', 'bbbbbbbb-0000-0000-0000-000000000001', 'owner', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 'member', now());
insert into cov.cov_borrowers (id, client_id, name, is_sample) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'A Borrower', false),
  ('c0000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', 'B Borrower', false);
insert into cov.cov_facilities (id, client_id, borrower_id, name, lender, outstanding, is_sample, created_by) values
  ('f0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'A Loan', 'Bank', 1000, false, '00000000-0000-0000-0000-0000000000a2');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
insert into t_res (name, ok, info) select 'owner works in company A', cov.cov_current_client() = 'aaaaaaaa-0000-0000-0000-000000000001', cov.cov_current_client()::text;
select pg_temp.check('a facility can''t move to company B',
  $q$update cov.cov_facilities set client_id = 'bbbbbbbb-0000-0000-0000-000000000001', borrower_id = 'c0000000-0000-0000-0000-0000000000b1' where id = 'f0000000-0000-0000-0000-000000000001'$q$, '%');
select pg_temp.check('a facility can''t point at company B''s borrower',
  $q$update cov.cov_facilities set borrower_id = 'c0000000-0000-0000-0000-0000000000b1' where id = 'f0000000-0000-0000-0000-000000000001'$q$, '%foreign key%');
select pg_temp.check('a facility can''t change its id',
  $q$update cov.cov_facilities set id = 'f0000000-0000-0000-0000-0000000000ff' where id = 'f0000000-0000-0000-0000-000000000001'$q$, '%can''t change its id%');
select pg_temp.check('a borrower can''t change its id',
  $q$update cov.cov_borrowers set id = 'c0000000-0000-0000-0000-0000000000ff' where id = 'c0000000-0000-0000-0000-000000000001'$q$, '%');
select pg_temp.check('rewriting who created a facility is accepted but ignored',
  $q$update cov.cov_facilities set created_by = '00000000-0000-0000-0000-0000000000a1', created_at = now() - interval '9 years' where id = 'f0000000-0000-0000-0000-000000000001'$q$, null);
select pg_temp.check('an ordinary edit with the same id and company (as an upsert sends it) works',
  $q$update cov.cov_facilities set id = id, client_id = client_id, name = 'A Loan renamed' where id = 'f0000000-0000-0000-0000-000000000001'$q$, null);
reset role;
insert into t_res (name, ok, info) select 'created_by kept', created_by = '00000000-0000-0000-0000-0000000000a2', created_by::text from cov.cov_facilities where id = 'f0000000-0000-0000-0000-000000000001';
insert into t_res (name, ok, info) select 'created_at kept', created_at > now() - interval '1 day', created_at::text from cov.cov_facilities where id = 'f0000000-0000-0000-0000-000000000001';
insert into t_res (name, ok, info) select 'edit saved and row still in company A', name = 'A Loan renamed' and client_id = 'aaaaaaaa-0000-0000-0000-000000000001', name from cov.cov_facilities where id = 'f0000000-0000-0000-0000-000000000001';
insert into t_res (name, ok, info) select 'company B untouched', (select count(*) from cov.cov_facilities where client_id = 'bbbbbbbb-0000-0000-0000-000000000001') = 0, null;
insert into t_res (name, ok, info) select 'trigger on all 10 tables', (select count(*) from pg_trigger where tgname like 'a\_cov\_%\_pin\_keys') = 10, null;
-- The owner (a definer function or migration) can still fix keys.
update cov.cov_facilities set created_by = '00000000-0000-0000-0000-0000000000a1' where id = 'f0000000-0000-0000-0000-000000000001';
insert into t_res (name, ok, info) select 'trusted role is unaffected', created_by = '00000000-0000-0000-0000-0000000000a1', null from cov.cov_facilities where id = 'f0000000-0000-0000-0000-000000000001';

select case when ok then 'PASS ' || name else 'FAIL ' || name || ': ' || coalesce(info, '') end from t_res order by n;
select count(*) filter (where ok) || ' passed, ' || count(*) filter (where not ok) || ' failed' from t_res;
rollback;
