-- cov_0015: security alerts for the platform admin (product-principles.md,
-- "Alerts to the platform admin for unusual activity").
--
-- cov_rate_hit() now records an event the moment a limit is reached: an
-- account locked after repeated failed passwords, an address refused for too
-- many sign-in attempts, sign-ups or emails, a user at the hourly import or
-- share-link limit, an address opening the share page too often. Events keep
-- only the first 12 characters of the hashed key, never an email or address.
-- cov_security_events() returns recent events to platform admins only.
-- Events older than 90 days are pruned as the table is used.
--
-- Additive (cov_rate_hit is replaced with the same signature and result).
-- Down: supabase/rollback/cov_0015_down.sql.

create table if not exists cov_private.security_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null,
  key_prefix text not null check (key_prefix ~ '^[0-9a-f]{12}$'),
  hits integer not null
);
create index if not exists security_events_at_idx on cov_private.security_events (at desc);
alter table cov_private.security_events enable row level security;
revoke all on cov_private.security_events from public, anon, authenticated;

create or replace function cov.cov_rate_hit(p_bucket text, p_key text, p_limit integer, p_window integer)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_hits integer;
begin
  if not cov_private.rate_bucket_ok(p_bucket, p_key, p_limit, p_window) then
    raise exception 'invalid rate limit request' using errcode = '22023';
  end if;
  insert into cov_private.rate_buckets as b (bucket, key, window_start, hits)
  values (p_bucket, p_key, now(), 1)
  on conflict (bucket, key) do update
     set hits = case when b.window_start < now() - make_interval(secs => p_window) then 1 else b.hits + 1 end,
         window_start = case when b.window_start < now() - make_interval(secs => p_window) then now() else b.window_start end
  returning hits into v_hits;
  -- The account bucket counts failures: the lock starts at the limit. Other
  -- buckets count attempts: the first refusal is limit + 1.
  if (p_bucket = 'sign_in_account' and v_hits = p_limit) or (p_bucket <> 'sign_in_account' and v_hits = p_limit + 1) then
    insert into cov_private.security_events (kind, key_prefix, hits) values (p_bucket, left(p_key, 12), v_hits);
  end if;
  if random() < 0.02 then
    delete from cov_private.rate_buckets where window_start < now() - interval '1 day';
    delete from cov_private.security_events where at < now() - interval '90 days';
  end if;
  return v_hits <= p_limit;
end;
$$;
revoke all on function cov.cov_rate_hit(text, text, integer, integer) from public;
grant execute on function cov.cov_rate_hit(text, text, integer, integer) to anon, authenticated;

create or replace function cov.cov_security_events(p_days integer default 7)
returns table (at timestamptz, kind text, key_prefix text, hits integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not cov.cov_is_platform_admin() then
    raise exception 'Only a platform admin can read security events.' using errcode = '42501';
  end if;
  return query
    select e.at, e.kind, e.key_prefix, e.hits
      from cov_private.security_events e
     where e.at >= now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 90))
     order by e.at desc
     limit 200;
end;
$$;
revoke all on function cov.cov_security_events(integer) from public, anon;
grant execute on function cov.cov_security_events(integer) to authenticated;

notify pgrst, 'reload schema';
