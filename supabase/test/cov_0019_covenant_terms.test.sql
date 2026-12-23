-- Tests for cov_0019 (audit 23 Dec 2026: COV-27, COV-28, COV-10 columns and
-- the COV-07 limiter). The limiter's abuse cases are in the golden case
-- tests/golden/covenant/COV-07/test.sql, which run.sh also runs.
\set ON_ERROR_STOP on
\set QUIET on
begin;

create temp table t_res (n serial, name text, ok boolean, info text);
grant all on t_res to authenticated, anon;
grant usage on sequence t_res_n_seq to authenticated, anon;

insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000019a1', 'owner19@a.test', now());
insert into public.cfo_clients (id, name) values ('aaaaaaaa-0000-0000-0000-000000000019', 'Borrower 19');
insert into public.cfo_profiles (user_id, email, status) values ('00000000-0000-0000-0000-0000000019a1', 'owner19@a.test', 'active');
insert into public.cfo_memberships (user_id, client_id, role) values ('00000000-0000-0000-0000-0000000019a1', 'aaaaaaaa-0000-0000-0000-000000000019', 'owner');
insert into cov.cov_borrowers (id, client_id, name) values ('c0000000-0000-0000-0000-000000000019', 'aaaaaaaa-0000-0000-0000-000000000019', 'B19');
insert into cov.cov_facilities (id, client_id, borrower_id, name) values ('f0000000-0000-0000-0000-000000000019', 'aaaaaaaa-0000-0000-0000-000000000019', 'c0000000-0000-0000-0000-000000000019', 'TL');
insert into cov.cov_financials (id, client_id, borrower_id, period_end, period_months) values ('e0000000-0000-0000-0000-000000000019', 'aaaaaaaa-0000-0000-0000-000000000019', 'c0000000-0000-0000-0000-000000000019', '2026-12-31', 3);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000019a1', true);
set local role authenticated;
do $$
declare v uuid; a uuid;
begin
  insert into cov.cov_covenants (facility_id, metric, operator, threshold, first_test_date)
  values ('f0000000-0000-0000-0000-000000000019', 'interest_cover', 'min', 3, '2025-03-31') returning id into v;
  insert into t_res (name, ok) values ('new covenant: no closing date, no consecutive-cure bar', (select annualise_from is null and not no_consecutive_cures from cov.cov_covenants where id = v));
  update cov.cov_covenants set annualise_from = '2025-01-01', no_consecutive_cures = true where id = v;
  insert into t_res (name, ok) values ('closing date and cure bar are saved', (select annualise_from = '2025-01-01' and no_consecutive_cures from cov.cov_covenants where id = v));

  insert into cov.cov_adjustments (financial_id, category, amount, description) values ('e0000000-0000-0000-0000-000000000019', 'restructuring', 5, 'x') returning id into a;
  insert into t_res (name, ok) values ('adjustment basis defaults to period', (select basis = 'period' from cov.cov_adjustments where id = a));
  insert into cov.cov_adjustments (financial_id, category, amount, description, basis) values ('e0000000-0000-0000-0000-000000000019', 'run_rate_synergies', 10, 'y', 'test_date') returning id into a;
  insert into t_res (name, ok) values ('test-date basis is accepted', (select basis = 'test_date' from cov.cov_adjustments where id = a));
  begin
    insert into cov.cov_adjustments (financial_id, category, amount, description, basis) values ('e0000000-0000-0000-0000-000000000019', 'other', 1, 'z', 'ltm');
    insert into t_res (name, ok, info) values ('unknown basis refused', false, 'accepted');
  exception when check_violation then insert into t_res (name, ok) values ('unknown basis refused', true); end;

  -- A signed-in user's own bucket follows the database limit (import_user 30).
  for i in 1..30 loop perform cov.cov_rate_hit('import_user', repeat('0', 64), 1000, 60); end loop;
  insert into t_res (name, ok) values ('per-user bucket: 31st import refused', not cov.cov_rate_hit('import_user', repeat('1', 64), 1, 60));
  insert into t_res (name, ok) values ('per-user bucket reads as blocked', cov.cov_rate_blocked('import_user', repeat('2', 64), 1, 60));
end $$;
reset role;

insert into t_res (name, ok) values ('rate limits are not readable by API roles', not has_table_privilege('anon', 'cov_private.rate_limits', 'select') and not has_table_privilege('authenticated', 'cov_private.rate_limits', 'select'));
insert into t_res (name, ok) values ('unknown bucket refused', (select count(*) = 0 from cov_private.rate_limits where bucket = 'nope'));

select case when ok then 'PASS ' || name else 'FAIL ' || name || coalesce(': ' || info, '') end as result from t_res order by n;
select format('%s passed, %s failed', count(*) filter (where ok), count(*) filter (where not ok)) as total from t_res;
rollback;
