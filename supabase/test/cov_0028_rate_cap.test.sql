-- Tests for cov_0028 (PLAT-06): anon can use the pre-session buckets, can't use
-- per-user buckets or malformed keys, and can't grow a bucket past 20,000 live keys.
\set ON_ERROR_STOP on
\set QUIET on
begin;
create temp table t_res (n serial, name text, ok boolean, info text);
grant all on t_res to anon, authenticated;
grant usage on sequence t_res_n_seq to anon, authenticated;
create function pg_temp.check(p_name text, p_sql text, p_err text) returns void language plpgsql as $f$
declare v_msg text;
begin
  begin execute p_sql; v_msg := null;
  exception when others then v_msg := sqlerrm; end;
  if p_err is null then insert into t_res (name, ok, info) values (p_name, v_msg is null, v_msg);
  else insert into t_res (name, ok, info) values (p_name, v_msg like p_err, coalesce(v_msg, 'no error')); end if;
end $f$;

set local role anon;
select pg_temp.check('anon counts a sign-in address attempt', $q$select cov.cov_rate_hit('sign_in_ip', repeat('a', 64), 0, 0)$q$, null);
select pg_temp.check('anon reads a sign-in account bucket', $q$select cov.cov_rate_blocked('sign_in_account', repeat('b', 64), 0, 0)$q$, null);
select pg_temp.check('anon refused a per-user bucket', $q$select cov.cov_rate_hit('import_user', repeat('a', 64), 0, 0)$q$, '%Sign in first%');
select pg_temp.check('anon refused a key that is not 64 hex', $q$select cov.cov_rate_hit('sign_in_ip', 'victim@example.com', 0, 0)$q$, '%invalid rate limit%');
select pg_temp.check('anon refused an unknown bucket', $q$select cov.cov_rate_hit('nope', repeat('a', 64), 0, 0)$q$, '%invalid rate limit%');
select pg_temp.check('anon can''t read the bucket table', $q$select count(*) from cov_private.rate_buckets$q$, '%permission denied%');

reset role;
insert into cov_private.rate_buckets (bucket, key, window_start, hits)
select 'share_view_ip', encode(sha256(convert_to(g::text, 'UTF8')), 'hex'), now(), 1 from generate_series(1, 20000) g;
set local role anon;
select pg_temp.check('a full bucket still allows a new key', $q$do $d$ begin if not cov.cov_rate_hit('share_view_ip', repeat('c', 64), 0, 0) then raise exception 'refused'; end if; end $d$$q$, null);
reset role;
insert into t_res (name, ok, info) select 'a full bucket does not store the new key', not exists (select 1 from cov_private.rate_buckets where bucket = 'share_view_ip' and key = repeat('c', 64)), null;
insert into t_res (name, ok, info) select 'a full bucket logs one event', (select count(*) from cov_private.security_events where kind = 'rate_table_full') = 1, null;
set local role anon;
select pg_temp.check('an existing key in a full bucket is still counted', $q$select cov.cov_rate_hit('share_view_ip', encode(sha256(convert_to('1', 'UTF8')), 'hex'), 0, 0)$q$, null);
reset role;
insert into t_res (name, ok, info) select 'existing key hits went to 2', (select hits from cov_private.rate_buckets where bucket = 'share_view_ip' and key = encode(sha256(convert_to('1', 'UTF8')), 'hex')) = 2, null;
update cov_private.rate_buckets set window_start = now() - interval '1 hour' where bucket = 'share_view_ip';
set local role anon;
select pg_temp.check('expired rows don''t count toward the cap', $q$select cov.cov_rate_hit('share_view_ip', repeat('d', 64), 0, 0)$q$, null);
reset role;
insert into t_res (name, ok, info) select 'new key stored once old rows expired', exists (select 1 from cov_private.rate_buckets where bucket = 'share_view_ip' and key = repeat('d', 64)), null;

select case when ok then 'PASS ' || name else 'FAIL ' || name || ': ' || coalesce(info, '') end from t_res order by n;
select count(*) filter (where ok) || ' passed, ' || count(*) filter (where not ok) || ' failed' from t_res;
rollback;
