-- Undo cov_0015: stops recording security events and removes them.
-- cov_rate_hit goes back to the cov_0014 version.
drop function if exists cov.cov_security_events(integer);
create or replace function cov.cov_rate_hit(p_bucket text, p_key text, p_limit integer, p_window integer)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare v_hits integer;
begin
  if not cov_private.rate_bucket_ok(p_bucket, p_key, p_limit, p_window) then
    raise exception 'invalid rate limit request' using errcode = '22023';
  end if;
  insert into cov_private.rate_buckets as b (bucket, key, window_start, hits) values (p_bucket, p_key, now(), 1)
  on conflict (bucket, key) do update
     set hits = case when b.window_start < now() - make_interval(secs => p_window) then 1 else b.hits + 1 end,
         window_start = case when b.window_start < now() - make_interval(secs => p_window) then now() else b.window_start end
  returning hits into v_hits;
  if random() < 0.02 then delete from cov_private.rate_buckets where window_start < now() - interval '1 day'; end if;
  return v_hits <= p_limit;
end; $$;
drop table if exists cov_private.security_events;
notify pgrst, 'reload schema';
