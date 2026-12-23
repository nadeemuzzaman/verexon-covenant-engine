-- Copied from the audit golden harness (audit-2026-12-23/golden/covenant/_harness). Test-only.
-- Minimal Supabase + Verexon platform shim so the cov_* migrations apply on plain Postgres 16.
-- Test-harness only. Mirrors: roles anon/authenticated/service_role, auth.uid() from request.jwt.claim.sub,
-- auth.users, and the shared platform tables the migrations reference.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin noinherit bypassrls; end if;
end $$;
grant anon, authenticated, service_role to postgres;
create extension if not exists pgcrypto;
create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now(), last_sign_in_at timestamptz
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function auth.role() returns text language sql stable as $$
  select nullif(current_setting('request.jwt.claim.role', true), '') $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant execute on all functions in schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
create table if not exists public.cfo_clients (
  id uuid primary key default gen_random_uuid(), name text, currency text default 'USD', books_currency text default 'USD', status text default 'active', created_at timestamptz default now(), updated_at timestamptz default now()
);
create table if not exists public.cfo_profiles (
  user_id uuid primary key, email text, full_name text, company text, status text default 'active', is_platform_admin boolean default false, created_at timestamptz default now(), updated_at timestamptz default now()
);
create table if not exists public.cfo_memberships (
  user_id uuid, client_id uuid references public.cfo_clients(id) on delete cascade, role text, created_at timestamptz default now(), primary key (user_id, client_id)
);
create table if not exists public.cfo_settings (
  id int primary key default 1, product_name text default 'Verexon', support_email text default 'support@example.com', require_approval boolean default false, admin_emails text[] default '{}', updated_at timestamptz default now()
);
insert into public.cfo_settings (id) values (1) on conflict do nothing;
create schema if not exists platform;
create or replace function platform.active_workspace_for(p_user uuid, p_kind text) returns uuid language sql stable as $$ select null::uuid $$;
grant usage on schema platform to anon, authenticated, service_role;
grant execute on function platform.active_workspace_for(uuid, text) to anon, authenticated, service_role;
create table if not exists public.platform_fx_rates (rate_date date primary key, rates jsonb, source text);
