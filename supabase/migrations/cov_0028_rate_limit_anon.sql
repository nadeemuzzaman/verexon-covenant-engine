-- cov_0028: rate-limit functions open to anon (platform audit PLAT-06).
--
-- Finding: cov.cov_rate_hit and cov.cov_rate_blocked can be called by anon.
-- Decision: anon keeps execute. Sign-in, sign-up, emailed links and the share page
-- call them before there is a session (src/app/(auth)/actions.ts,
-- src/app/share/[token]/page.tsx), and the per-user buckets already refuse anon
-- (cov_0019, rate_key). Keys are 64-hex HMACs made with COV_RATE_LIMIT_SECRET, so a
-- caller without the secret can't fill or read a real visitor's bucket.
-- What was left: anon could store endless made-up keys. This caps each bucket at
-- 20,000 live keys; past that a new key is not stored and the call is allowed.
-- Rollback: supabase/rollback/cov_0028_down.sql. Test: supabase/test/cov_0028_rate_cap.test.sql.
begin;
set local lock_timeout = '5s';

create or replace function cov.cov_rate_hit(p_bucket text, p_key text, p_limit integer, p_window integer)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rule cov_private.rate_limits%rowtype;
  v_key text;
  v_hits integer;
  v_recent integer;
  v_live integer;
begin
  -- p_limit and p_window are kept for compatibility and ignored (COV-07).
  select * into v_rule from cov_private.rate_limits r where r.bucket = p_bucket;
  if not found then
    raise exception 'invalid rate limit request' using errcode = '22023';
  end if;
  v_key := cov_private.rate_key(p_bucket, p_key, v_rule.per_user);
  -- PLAT-06: anon keeps execute because sign-in, sign-up, emailed links and the
  -- share page run before there is a session. Keys are HMACs only the server can
  -- make, so anon can't fill a real visitor's bucket; what it could do is add
  -- endless made-up keys. A new key is not stored once a bucket holds 20,000 live
  -- rows; the call is allowed (address limits fail open) and one event is logged.
  if not exists (select 1 from cov_private.rate_buckets b where b.bucket = p_bucket and b.key = v_key) then
    select count(*) into v_live from (
      select 1 from cov_private.rate_buckets b
       where b.bucket = p_bucket and b.window_start >= now() - make_interval(secs => v_rule.window_seconds)
       limit 20000) s;
    if v_live >= 20000 then
      if not exists (select 1 from cov_private.security_events e where e.kind = 'rate_table_full' and e.at > now() - interval '10 minutes') then
        insert into cov_private.security_events (kind, key_prefix, hits) values ('rate_table_full', left(v_key, 12), v_live);
      end if;
      return true;
    end if;
  end if;
  insert into cov_private.rate_buckets as b (bucket, key, window_start, hits)
  values (p_bucket, v_key, now(), 1)
  on conflict (bucket, key) do update
     set hits = case when b.window_start < now() - make_interval(secs => v_rule.window_seconds) then 1 else b.hits + 1 end,
         window_start = case when b.window_start < now() - make_interval(secs => v_rule.window_seconds) then now() else b.window_start end
  returning hits into v_hits;
  -- The account bucket counts failures: the lock starts at the limit. Other
  -- buckets count attempts: the first refusal is limit + 1. At most 30 events
  -- per bucket in ten minutes, so a flood can't push real alerts out of view.
  if (p_bucket = 'sign_in_account' and v_hits = v_rule.max_hits) or (p_bucket <> 'sign_in_account' and v_hits = v_rule.max_hits + 1) then
    select count(*) into v_recent from cov_private.security_events e where e.kind = p_bucket and e.at > now() - interval '10 minutes';
    if v_recent < 30 then
      insert into cov_private.security_events (kind, key_prefix, hits) values (p_bucket, left(v_key, 12), v_hits);
    end if;
  end if;
  if random() < 0.02 then
    delete from cov_private.rate_buckets b
     using cov_private.rate_limits r
     where r.bucket = b.bucket and b.window_start < now() - make_interval(secs => r.window_seconds);
    delete from cov_private.security_events where at < now() - interval '90 days';
  end if;
  return v_hits <= v_rule.max_hits;
end;
$$;

revoke all on function cov.cov_rate_hit(text, text, integer, integer) from public;
grant execute on function cov.cov_rate_hit(text, text, integer, integer) to anon, authenticated;

commit;
