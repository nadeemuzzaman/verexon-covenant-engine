-- cov_0004: move every Covenant Engine table and RPC from `public` into its
-- own schema `cov`, as the platform layout asks (one schema per suite).
--
-- What moves, with its data, keys, indexes, row-level security policies,
-- triggers and grants: every public table, sequence and function whose name
-- starts with cov_. ALTER ... SET SCHEMA keeps each object's identity, so
-- policies, triggers, defaults and foreign keys keep working untouched.
-- Function bodies are text, so every function in cov and cov_private that
-- names a public.cov_ object is rewritten to name cov.cov_ instead.
--
-- What stays:
--   cov_private  private helpers, never exposed through the API.
--   public.cov_certificates  a read-only view for CFO Suite's board pack
--                (service role only), the published interface in interop.md.
--
-- After this migration the API must expose the schema `cov` (PostgREST
-- db_schema), and the app reads and writes through schema `cov`.
-- Runs in one transaction: either everything moves or nothing does.

begin;

create schema if not exists cov;
comment on schema cov is 'Verexon Covenant Engine (suite schema).';
grant usage on schema cov to anon, authenticated, service_role;

do $$
declare
  r record;
  n_tables int := 0;
  n_functions int := 0;
  n_rewritten int := 0;
begin
  for r in
    select c.relname
    from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relkind in ('r', 'p') and c.relname like 'cov\_%'
  loop
    execute format('alter table public.%I set schema cov', r.relname);
    n_tables := n_tables + 1;
  end loop;

  -- Sequences owned by a moved column move with their table; this catches
  -- any that are not owned.
  for r in
    select c.relname
    from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relkind = 'S' and c.relname like 'cov\_%'
  loop
    execute format('alter sequence public.%I set schema cov', r.relname);
  end loop;

  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.proname like 'cov\_%'
  loop
    execute format('alter function %s set schema cov', r.sig);
    n_functions := n_functions + 1;
  end loop;

  for r in
    select p.oid
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname in ('cov', 'cov_private') and p.prosrc like '%public.cov\_%'
  loop
    execute replace(pg_get_functiondef(r.oid), 'public.cov_', 'cov.cov_');
    n_rewritten := n_rewritten + 1;
  end loop;

  if exists (
    select 1 from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relname like 'cov\_%'
      and not (c.relname = 'cov_certificates' and c.relkind = 'v')
  ) or exists (
    select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.proname like 'cov\_%'
  ) or exists (
    select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname not in ('pg_catalog', 'information_schema') and p.prosrc like '%public.cov\_%'
  ) then
    raise exception 'cov_0004: Covenant objects are still in public; nothing was changed';
  end if;

  raise notice 'cov_0004: moved % tables and % functions, rewrote % function bodies',
    n_tables, n_functions, n_rewritten;
end
$$;

-- CFO Suite's board pack reads approved compliance certificates with the
-- service role (src/lib/covenant-status.ts in CFO Suite). This view keeps that
-- read working unchanged. Forward (forecast) certificates are left out: they
-- are never compliance evidence.
create or replace view public.cov_certificates with (security_invoker = true) as
  select client_id, facility_id, test_date, status, approved_at, snapshot
  from cov.cov_certificates
  where kind = 'compliance';
comment on view public.cov_certificates is
  'Published read for CFO Suite (service role only). Source: cov.cov_certificates.';
revoke all on public.cov_certificates from public, anon, authenticated;
grant select on public.cov_certificates to service_role;

notify pgrst, 'reload schema';

commit;
