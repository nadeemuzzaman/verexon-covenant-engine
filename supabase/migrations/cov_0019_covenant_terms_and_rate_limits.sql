-- cov_0019: covenant terms from the second audit round, and a rate limiter
-- that callers can no longer steer (audit 23 Dec 2026).
--
-- COV-27  cov_covenants.annualise_from: the facility's closing date. For a
--         test whose twelve months start before it, finance charges (and for
--         debt service and fixed charge cover, interest and scheduled
--         principal) are the figures since closing, annualised. Null keeps
--         the plain twelve-month sums.
-- COV-28  cov_adjustments.basis: 'period' (a flow of that period, summed into
--         every twelve months that contain it, the existing treatment and the
--         default) or 'test_date' (a figure stated as at that period end for
--         the twelve months ending then, such as run-rate synergies, counted
--         only at the test on that date).
-- COV-10  cov_covenants.no_consecutive_cures: the agreement bars equity cures
--         at two consecutive test dates. Cure limits now count only cures that
--         were applied (engine change, no schema).
-- COV-07  The limiter no longer takes the limit or the window from the caller:
--         each bucket's limit and window live in cov_private.rate_limits.
--         Buckets about a signed-in user (imports, share links, investor
--         codes) are keyed on auth.uid() inside the database, so nobody can
--         fill another user's bucket, and anon can't use them at all. Security
--         events are capped per bucket so a flood can't push real alerts out.
--         The app now derives the keys for sign-in, sign-up and email buckets
--         with a server-held secret (COV_RATE_LIMIT_SECRET), so a caller who
--         knows a victim's email can't compute the key that locks them out.
--         The function signatures are unchanged, so the app deployed before
--         or after this migration keeps working; the limit and window it
--         passes are ignored.
--
-- Additive. WRITTEN, NOT APPLIED on production (needs Nadeem's yes).
-- Down: supabase/rollback/cov_0019_down.sql.

begin;

-- ---------------------------------------------------------------------------
-- COV-27 / COV-10: covenant terms
-- ---------------------------------------------------------------------------

alter table cov.cov_covenants add column if not exists annualise_from date;
comment on column cov.cov_covenants.annualise_from is
  'Closing date from which finance charges are annualised for test dates whose twelve months start before it (COV-27). Null: plain twelve-month sums.';

alter table cov.cov_covenants add column if not exists no_consecutive_cures boolean not null default false;
comment on column cov.cov_covenants.no_consecutive_cures is
  'The agreement bars equity cures at two consecutive test dates (COV-10).';

-- ---------------------------------------------------------------------------
-- COV-28: how an adjustment counts in the twelve months
-- ---------------------------------------------------------------------------

alter table cov.cov_adjustments add column if not exists basis text not null default 'period';
alter table cov.cov_adjustments drop constraint if exists cov_adjustments_basis_check;
alter table cov.cov_adjustments add constraint cov_adjustments_basis_check check (basis in ('period', 'test_date'));
comment on column cov.cov_adjustments.basis is
  'period: a flow of the period, summed into each twelve months containing it. test_date: a figure stated as at the period end for the twelve months ending then (run-rate synergies, pro forma acquisition EBITDA), counted only at the test on that date (COV-28).';

-- ---------------------------------------------------------------------------
-- COV-07: limits and windows held by the database
-- ---------------------------------------------------------------------------

create table if not exists cov_private.rate_limits (
  bucket text primary key,
  max_hits integer not null check (max_hits between 1 and 1000),
  window_seconds integer not null check (window_seconds between 60 and 86400),
  per_user boolean not null default false
);
alter table cov_private.rate_limits enable row level security;
revoke all on cov_private.rate_limits from public, anon, authenticated;
comment on table cov_private.rate_limits is
  'Limit and window per rate-limit bucket (COV-07). Must match LIMITS in src/lib/rate-limit.ts (a unit test checks).';

insert into cov_private.rate_limits (bucket, max_hits, window_seconds, per_user) values
  ('sign_in_ip', 30, 900, false),
  ('sign_in_account', 8, 900, false),
  ('sign_up_ip', 5, 3600, false),
  ('email_ip', 10, 3600, false),
  ('email_account', 3, 3600, false),
  ('import_user', 30, 3600, true),
  ('share_create_user', 20, 3600, true),
  ('share_view_ip', 60, 600, false),
  ('pe_code_user', 20, 3600, true)
on conflict (bucket) do update
   set max_hits = excluded.max_hits, window_seconds = excluded.window_seconds, per_user = excluded.per_user;

-- The key a bucket row is stored under: the caller's hashed key, or for a
-- per-user bucket the signed-in user's own id (the caller's key is ignored).
create or replace function cov_private.rate_key(p_bucket text, p_key text, p_per_user boolean)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if p_per_user then
    if v_uid is null then
      raise exception 'Sign in first.' using errcode = '42501';
    end if;
    return encode(sha256(convert_to('verexon-cov-user:' || p_bucket || ':' || v_uid::text, 'UTF8')), 'hex');
  end if;
  if p_key is null or p_key !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid rate limit request' using errcode = '22023';
  end if;
  return p_key;
end;
$$;
revoke all on function cov_private.rate_key(text, text, boolean) from public, anon, authenticated;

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
begin
  -- p_limit and p_window are kept for compatibility and ignored (COV-07).
  select * into v_rule from cov_private.rate_limits r where r.bucket = p_bucket;
  if not found then
    raise exception 'invalid rate limit request' using errcode = '22023';
  end if;
  v_key := cov_private.rate_key(p_bucket, p_key, v_rule.per_user);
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

create or replace function cov.cov_rate_blocked(p_bucket text, p_key text, p_limit integer, p_window integer)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rule cov_private.rate_limits%rowtype;
  v_key text;
begin
  select * into v_rule from cov_private.rate_limits r where r.bucket = p_bucket;
  if not found then
    raise exception 'invalid rate limit request' using errcode = '22023';
  end if;
  v_key := cov_private.rate_key(p_bucket, p_key, v_rule.per_user);
  return exists (
    select 1 from cov_private.rate_buckets b
     where b.bucket = p_bucket and b.key = v_key and b.hits >= v_rule.max_hits
       and b.window_start >= now() - make_interval(secs => v_rule.window_seconds)
  );
end;
$$;

revoke all on function cov.cov_rate_hit(text, text, integer, integer) from public;
revoke all on function cov.cov_rate_blocked(text, text, integer, integer) from public;
grant execute on function cov.cov_rate_hit(text, text, integer, integer) to anon, authenticated;
grant execute on function cov.cov_rate_blocked(text, text, integer, integer) to anon, authenticated;

commit;

notify pgrst, 'reload schema';
