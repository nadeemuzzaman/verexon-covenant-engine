-- cov_0014: security hardening pass (product-principles.md, "Security against
-- AI-assisted attackers").
--
-- 1. cov_workspace_settings: members could update the row directly and change
--    the signatory shown on certificates, the perspective or the watch buffer,
--    skipping the owner/admin check in cov_update_workspace(). The app never
--    writes the table directly, so direct insert and update are revoked.
-- 2. Trigger functions in cov_private are not callable by API roles.
-- 3. Backup tables in cov_backup get RLS (no policies) as defence in depth;
--    the schema is already closed to anon and authenticated.
-- 4. Rate limits that work although sign-in runs on the server (Supabase
--    sees the server's address, so its own per-address limit can't tell
--    visitors apart). The app passes hashed keys (address, account, user);
--    no address or email is stored. cov_rate_hit() counts one attempt in a
--    fixed window and says whether it is allowed; cov_rate_blocked() only
--    reads. Old rows are pruned as the table is used.
--
-- Additive except the two revokes. Down: supabase/rollback/cov_0014_down.sql.

revoke insert, update on cov.cov_workspace_settings from authenticated;

revoke execute on function cov_private.touch_updated_at() from public, anon, authenticated;
revoke execute on function cov_private.stamp_rating() from public, anon, authenticated;

do $$
declare
  t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'cov_backup' and c.relkind = 'r'
  loop
    execute format('alter table cov_backup.%I enable row level security', t);
  end loop;
end $$;

create table if not exists cov_private.rate_buckets (
  bucket text not null,
  key text not null check (key ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null default now(),
  hits integer not null default 0,
  primary key (bucket, key)
);
alter table cov_private.rate_buckets enable row level security;
revoke all on cov_private.rate_buckets from public, anon, authenticated;

create or replace function cov_private.rate_bucket_ok(p_bucket text, p_key text, p_limit integer, p_window integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_bucket in ('sign_in_ip', 'sign_in_account', 'sign_up_ip', 'email_ip', 'email_account', 'import_user', 'share_create_user', 'share_view_ip')
     and p_key ~ '^[0-9a-f]{64}$'
     and p_limit between 1 and 1000
     and p_window between 60 and 86400
$$;
revoke execute on function cov_private.rate_bucket_ok(text, text, integer, integer) from public, anon, authenticated;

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
  if random() < 0.02 then
    delete from cov_private.rate_buckets where window_start < now() - interval '1 day';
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

notify pgrst, 'reload schema';
