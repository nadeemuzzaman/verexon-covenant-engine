-- Rolls back cov_0019 (covenant terms and rate limiter).
-- Restores cov_rate_hit / cov_rate_blocked as they were after cov_0015 and
-- cov_0017 (limit and window from the caller), drops cov_private.rate_limits
-- and cov_private.rate_key, and drops cov_covenants.annualise_from,
-- cov_covenants.no_consecutive_cures and cov_adjustments.basis.
-- Note: dropping the columns loses each covenant's closing date and cure
-- restriction and each adjustment's basis; every adjustment then counts as a
-- period flow again. Deploy the app release before cov_0019 first, or the
-- app will try to write the dropped columns.

begin;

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

create or replace function cov.cov_rate_blocked(p_bucket text, p_key text, p_limit integer, p_window integer)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not cov_private.rate_bucket_ok(p_bucket, p_key, p_limit, p_window) then
    raise exception 'invalid rate limit request' using errcode = '22023';
  end if;
  return exists (
    select 1 from cov_private.rate_buckets b
     where b.bucket = p_bucket and b.key = p_key and b.hits >= p_limit
       and b.window_start >= now() - make_interval(secs => p_window)
  );
end;
$$;

revoke all on function cov.cov_rate_hit(text, text, integer, integer) from public;
revoke all on function cov.cov_rate_blocked(text, text, integer, integer) from public;
grant execute on function cov.cov_rate_hit(text, text, integer, integer) to anon, authenticated;
grant execute on function cov.cov_rate_blocked(text, text, integer, integer) to anon, authenticated;

drop function if exists cov_private.rate_key(text, text, boolean);
drop table if exists cov_private.rate_limits;

alter table cov.cov_adjustments drop constraint if exists cov_adjustments_basis_check;
alter table cov.cov_adjustments drop column if exists basis;
alter table cov.cov_covenants drop column if exists no_consecutive_cures;
alter table cov.cov_covenants drop column if exists annualise_from;

commit;

notify pgrst, 'reload schema';
