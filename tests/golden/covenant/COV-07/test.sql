-- COV-07 golden SQL test: nobody can steer the rate limiter through the API.
--
-- Adapted (cov_0019) under the alternative this case's README allows: the
-- limiter stays callable by anon (sign-in, sign-up and email forms run before a
-- session exists and the app holds no service-role key), but
--   * limit and window come from the database, never from the caller;
--   * per-user buckets are keyed on auth.uid() inside the database, so one
--     user can't fill another's bucket, and anon can't use them;
--   * security events are capped per bucket, so a flood can't hide real alerts;
--   * account keys are HMAC'd in the app with a server-held secret
--     (COV_RATE_LIMIT_SECRET), so the public "verexon-cov:..." SHA-256 formula
--     no longer gives the key that locks a victim out. That part lives in
--     src/lib/rate-limit.ts and is covered by src/lib/rate-limit.test.ts.
-- Prints GOLDEN PASS COV-07 or GOLDEN FAIL COV-07: <reasons>.
begin;
create temp table golden_log (k text, v text);
grant all on golden_log to anon, authenticated;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000c701', 'attacker@x.test', now()),
  ('00000000-0000-0000-0000-00000000c702', 'victim@borrower.test', now());

set local role anon;
do $$
declare
  k text := encode(sha256(convert_to('verexon-cov:email_account:someone@borrower.test', 'UTF8')), 'hex');
  i int; ok boolean; last boolean;
begin
  -- Caller-chosen limit: p_limit 1000 must be ignored (email_account allows 3).
  for i in 1..4 loop last := cov.cov_rate_hit('email_account', k, 1000, 60); end loop;
  insert into golden_log values ('custom_limit_ignored', (not last)::text);
  -- Per-user buckets are not open to anon.
  begin
    ok := cov.cov_rate_hit('import_user', repeat('a', 64), 30, 3600);
    insert into golden_log values ('anon_user_bucket', 'allowed');
  exception when insufficient_privilege then insert into golden_log values ('anon_user_bucket', 'denied');
            when others then insert into golden_log values ('anon_user_bucket', 'error: ' || sqlerrm); end;
end $$;
reset role;

-- Caller-chosen window: age the row by two minutes, then call with p_window 60.
-- With the caller's window the row would reset to 1 hit and be allowed.
update cov_private.rate_buckets set window_start = now() - interval '2 minutes'
 where bucket = 'email_account' and key = encode(sha256(convert_to('verexon-cov:email_account:someone@borrower.test', 'UTF8')), 'hex');
set local role anon;
do $$
declare k text := encode(sha256(convert_to('verexon-cov:email_account:someone@borrower.test', 'UTF8')), 'hex');
begin
  insert into golden_log values ('custom_window_ignored', (not cov.cov_rate_hit('email_account', k, 1000, 60))::text);
end $$;
reset role;

-- One signed-in user can't fill another user's bucket, whatever key they pass.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c701', true);
do $$
declare
  victim_key text := encode(sha256(convert_to('verexon-cov:import_user:00000000-0000-0000-0000-00000000c702', 'UTF8')), 'hex');
  i int; ok boolean;
begin
  for i in 1..40 loop ok := cov.cov_rate_hit('import_user', victim_key, 1000, 86400); end loop;
  insert into golden_log values ('attacker_own_bucket_full', (not ok)::text);
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c702', true);
do $$
begin
  insert into golden_log values ('victim_still_allowed', cov.cov_rate_hit('import_user', repeat('b', 64), 30, 3600)::text);
end $$;
reset role;

-- A flood of fresh keys over the limit records at most 30 events per bucket.
delete from cov_private.security_events;
set local role anon;
do $$
declare i int; j int; ok boolean;
begin
  for i in 1..60 loop
    for j in 1..4 loop
      ok := cov.cov_rate_hit('email_account', encode(sha256(convert_to('flood' || i, 'UTF8')), 'hex'), 1, 60);
    end loop;
  end loop;
end $$;
reset role;
insert into golden_log select 'events_capped', (count(*) <= 30)::text from cov_private.security_events where kind = 'email_account';

do $$
declare reasons text := ''; r record;
begin
  for r in select * from golden_log loop
    if r.k = 'anon_user_bucket' and r.v <> 'denied' then reasons := reasons || 'anon can use a per-user bucket (' || r.v || '); '; end if;
    if r.k in ('custom_limit_ignored', 'custom_window_ignored', 'attacker_own_bucket_full', 'victim_still_allowed', 'events_capped') and r.v <> 'true' then
      reasons := reasons || r.k || ' = ' || r.v || '; ';
    end if;
  end loop;
  if (select count(*) from golden_log) < 6 then reasons := reasons || 'not every check ran; '; end if;
  if reasons = '' then raise notice 'GOLDEN PASS COV-07';
  else raise notice 'GOLDEN FAIL COV-07: %', reasons; end if;
end $$;
rollback;
