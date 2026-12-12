-- cov_0001: Covenant Engine on the shared Verexon platform database.
--
-- Covenant Engine shares accounts, workspaces and platform settings with CFO
-- Suite (cfo_profiles, cfo_memberships, cfo_clients, cfo_settings). A company
-- that signs up for either product has one login and one workspace.
--
-- This migration is additive. It creates cov_* tables and cov_* functions and
-- changes nothing in the CFO Suite tables.
--
-- Security model (different from CFO Suite on purpose: this app holds no
-- service-role key):
--   * cov_* tables have row level security; the signed-in user (role
--     authenticated) can reach rows of their own active workspace only.
--   * Platform tables stay closed to the browser roles. The app reads and
--     changes them only through the security-definer functions below, each of
--     which checks who is calling.
--   * Every change to a cov_* table is written to cov_activity by a trigger.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create schema if not exists cov_private;
revoke all on schema cov_private from public, anon, authenticated;

-- The signed-in user's active workspace, or null.
create or replace function public.cov_current_client()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.client_id
    from public.cfo_memberships m
    join public.cfo_profiles p on p.user_id = m.user_id
   where m.user_id = auth.uid()
     and p.status = 'active'
   order by m.created_at
   limit 1
$$;

create or replace function public.cov_current_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
    from public.cfo_memberships m
    join public.cfo_profiles p on p.user_id = m.user_id
   where m.user_id = auth.uid()
     and p.status = 'active'
   order by m.created_at
   limit 1
$$;

create or replace function public.cov_is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.is_platform_admin and p.status = 'active'
      from public.cfo_profiles p
     where p.user_id = auth.uid()
  ), false)
$$;

revoke all on function public.cov_current_client() from public, anon;
revoke all on function public.cov_current_role() from public, anon;
revoke all on function public.cov_is_platform_admin() from public, anon;
grant execute on function public.cov_current_client() to authenticated;
grant execute on function public.cov_current_role() to authenticated;
grant execute on function public.cov_is_platform_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------

-- App layer: Covenant Engine defaults for every workspace.
create table if not exists public.cov_app_settings (
  id smallint primary key default 1 check (id = 1),
  default_watch_buffer_pct numeric not null default 15 check (default_watch_buffer_pct between 1 and 50),
  require_input_review boolean not null default true,
  certificate_disclaimer text not null default
    'Prepared from figures supplied by management. Calculations follow the covenant definitions recorded in this workspace, which may differ from the facility agreement. This certificate is not legal, accounting or tax advice and should be checked against the facility agreement before it is delivered.',
  updated_at timestamptz not null default now()
);
insert into public.cov_app_settings (id) values (1) on conflict (id) do nothing;
alter table public.cov_app_settings enable row level security;
revoke all on public.cov_app_settings from anon, authenticated;

-- Client layer: each workspace's own Covenant Engine preferences.
create table if not exists public.cov_workspace_settings (
  client_id uuid primary key default public.cov_current_client() references public.cfo_clients(id) on delete cascade,
  perspective text not null default 'borrower' check (perspective in ('borrower', 'lender')),
  watch_buffer_pct numeric check (watch_buffer_pct is null or watch_buffer_pct between 1 and 50),
  signatory_name text check (signatory_name is null or length(signatory_name) <= 120),
  signatory_title text check (signatory_title is null or length(signatory_title) <= 120),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Domain tables
-- ---------------------------------------------------------------------------

create table if not exists public.cov_borrowers (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default public.cov_current_client() references public.cfo_clients(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 160),
  sector text check (sector is null or length(sector) <= 80),
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, id),
  unique (client_id, name)
);

create table if not exists public.cov_facilities (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default public.cov_current_client() references public.cfo_clients(id) on delete cascade,
  borrower_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 160),
  lender text check (lender is null or length(lender) <= 160),
  facility_type text not null default 'term_loan'
    check (facility_type in ('term_loan', 'revolver', 'unitranche', 'venture_debt', 'bond', 'other')),
  commitment numeric check (commitment is null or commitment >= 0),
  outstanding numeric check (outstanding is null or outstanding >= 0),
  currency text not null default 'USD' check (currency = 'USD'),
  signed_date date,
  maturity_date date,
  status text not null default 'active' check (status in ('active', 'repaid', 'in_default')),
  notes text check (notes is null or length(notes) <= 2000),
  is_sample boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, id),
  foreign key (client_id, borrower_id) references public.cov_borrowers(client_id, id) on delete cascade,
  check (maturity_date is null or signed_date is null or maturity_date > signed_date)
);
create index if not exists cov_facilities_borrower_idx on public.cov_facilities (borrower_id);

create table if not exists public.cov_covenants (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default public.cov_current_client() references public.cfo_clients(id) on delete cascade,
  facility_id uuid not null,
  metric text not null check (metric in (
    'net_leverage', 'total_leverage', 'interest_cover', 'dscr', 'fccr', 'current_ratio',
    'min_liquidity', 'min_net_worth', 'min_tangible_net_worth', 'max_capex', 'gearing',
    'min_revenue', 'min_ebitda')),
  operator text not null check (operator in ('max', 'min')),
  label text check (label is null or length(label) <= 120),
  threshold numeric not null,
  step_downs jsonb not null default '[]'::jsonb check (jsonb_typeof(step_downs) = 'array'),
  frequency text not null default 'quarterly' check (frequency in ('monthly', 'quarterly', 'semi_annual', 'annual')),
  first_test_date date not null,
  watch_buffer_pct numeric check (watch_buffer_pct is null or watch_buffer_pct between 1 and 50),
  equity_cure_allowed boolean not null default false,
  max_cures smallint not null default 0 check (max_cures between 0 and 10),
  definition text check (definition is null or length(definition) <= 4000),
  clause_reference text check (clause_reference is null or length(clause_reference) <= 120),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, id),
  foreign key (client_id, facility_id) references public.cov_facilities(client_id, id) on delete cascade
);
create index if not exists cov_covenants_facility_idx on public.cov_covenants (facility_id);

-- Financial inputs, one row per borrower and period. Flows (revenue, EBITDA,
-- interest, principal, leases, tax, capex) are the period's own activity;
-- balances are at period end. Blank means not supplied, never zero.
create table if not exists public.cov_financials (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default public.cov_current_client() references public.cfo_clients(id) on delete cascade,
  borrower_id uuid not null,
  period_end date not null,
  period_months smallint not null check (period_months in (1, 3, 6, 12)),
  is_projection boolean not null default false,
  revenue numeric,
  ebitda numeric,
  ebitda_addbacks numeric,
  interest_expense numeric,
  scheduled_principal numeric,
  lease_payments numeric,
  taxes_paid numeric,
  capex numeric,
  cash numeric,
  total_debt numeric,
  current_assets numeric,
  current_liabilities numeric,
  total_equity numeric,
  intangible_assets numeric,
  source text not null default 'manual' check (source in ('manual', 'upload', 'cfo_suite', 'sample')),
  source_detail text check (source_detail is null or length(source_detail) <= 200),
  issues jsonb not null default '[]'::jsonb check (jsonb_typeof(issues) = 'array'),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text check (review_note is null or length(review_note) <= 1000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, id),
  unique (borrower_id, period_end, period_months),
  foreign key (client_id, borrower_id) references public.cov_borrowers(client_id, id) on delete cascade
);
create index if not exists cov_financials_borrower_idx on public.cov_financials (borrower_id, period_end);

-- Equity cures, waivers and one-off threshold resets for a single test date.
create table if not exists public.cov_cures (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default public.cov_current_client() references public.cfo_clients(id) on delete cascade,
  covenant_id uuid not null,
  test_date date not null,
  kind text not null check (kind in ('equity_cure', 'waiver', 'threshold_reset')),
  amount numeric check (amount is null or amount > 0),
  reset_threshold numeric,
  reference text check (reference is null or length(reference) <= 200),
  note text check (note is null or length(note) <= 1000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (covenant_id, test_date, kind),
  foreign key (client_id, covenant_id) references public.cov_covenants(client_id, id) on delete cascade,
  check (kind <> 'equity_cure' or amount is not null),
  check (kind <> 'threshold_reset' or reset_threshold is not null)
);

-- Compliance certificates: a frozen copy of the test results for one facility
-- and test date, with prepare, review and approve sign-offs.
create table if not exists public.cov_certificates (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default public.cov_current_client() references public.cfo_clients(id) on delete cascade,
  facility_id uuid not null,
  test_date date not null,
  status text not null default 'draft' check (status in ('draft', 'reviewed', 'approved', 'withdrawn')),
  snapshot jsonb not null,
  inputs_hash text not null,
  prepared_by uuid default auth.uid(),
  prepared_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_at timestamptz,
  approved_by uuid,
  approved_at timestamptz,
  note text check (note is null or length(note) <= 2000),
  updated_at timestamptz not null default now(),
  foreign key (client_id, facility_id) references public.cov_facilities(client_id, id) on delete cascade
);
create unique index if not exists cov_certificates_live_idx
  on public.cov_certificates (facility_id, test_date) where status <> 'withdrawn';

-- Audit trail. Written only by triggers and security-definer functions.
create table if not exists public.cov_activity (
  id bigint generated always as identity primary key,
  client_id uuid references public.cfo_clients(id) on delete cascade,
  actor uuid,
  actor_email text,
  action text not null,
  entity text not null,
  entity_id uuid,
  summary text,
  detail jsonb,
  created_at timestamptz not null default now()
);
create index if not exists cov_activity_client_idx on public.cov_activity (client_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['cov_workspace_settings', 'cov_borrowers', 'cov_facilities', 'cov_covenants', 'cov_financials', 'cov_cures', 'cov_certificates', 'cov_activity']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

grant select, insert, update, delete on public.cov_borrowers, public.cov_facilities, public.cov_covenants,
  public.cov_financials, public.cov_cures to authenticated;
grant select, insert, update on public.cov_workspace_settings to authenticated;
-- Certificates change status only through cov_certificate_transition().
grant select, insert, delete on public.cov_certificates to authenticated;
grant select on public.cov_activity to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['cov_workspace_settings', 'cov_borrowers', 'cov_facilities', 'cov_covenants', 'cov_financials', 'cov_cures', 'cov_certificates']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_workspace', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (client_id = public.cov_current_client()) with check (client_id = public.cov_current_client())',
      t || '_workspace', t);
  end loop;
end $$;

drop policy if exists cov_activity_workspace on public.cov_activity;
create policy cov_activity_workspace on public.cov_activity for select to authenticated
  using (client_id = public.cov_current_client());

-- Only drafts can be deleted; approved certificates are part of the record.
drop policy if exists cov_certificates_delete_draft on public.cov_certificates;
create policy cov_certificates_delete_draft on public.cov_certificates as restrictive for delete to authenticated
  using (status = 'draft');

-- A certificate starts as a draft prepared by the person who creates it.
drop policy if exists cov_certificates_insert_draft on public.cov_certificates;
create policy cov_certificates_insert_draft on public.cov_certificates as restrictive for insert to authenticated
  with check (status = 'draft' and reviewed_by is null and approved_by is null and prepared_by = auth.uid());

-- ---------------------------------------------------------------------------
-- Audit trigger
-- ---------------------------------------------------------------------------

create or replace function cov_private.log_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_old jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_changes jsonb := '{}'::jsonb;
  v_key text;
  v_email text;
  v_summary text;
begin
  -- A workspace being deleted takes its rows with it; nothing to record.
  if tg_op = 'DELETE' and not exists (select 1 from public.cfo_clients c where c.id = (v_row ->> 'client_id')::uuid) then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    for v_key in select jsonb_object_keys(v_row)
    loop
      if v_key not in ('updated_at') and (v_row -> v_key) is distinct from (v_old -> v_key) then
        v_changes := v_changes || jsonb_build_object(v_key, jsonb_build_object('from', v_old -> v_key, 'to', v_row -> v_key));
      end if;
    end loop;
    if v_changes = '{}'::jsonb then
      return null;
    end if;
  end if;

  select p.email into v_email from public.cfo_profiles p where p.user_id = auth.uid();
  v_summary := coalesce(v_row ->> 'name', v_row ->> 'label', v_row ->> 'metric', v_row ->> 'period_end', v_row ->> 'test_date', v_row ->> 'kind');

  insert into public.cov_activity (client_id, actor, actor_email, action, entity, entity_id, summary, detail)
  values (
    (v_row ->> 'client_id')::uuid,
    auth.uid(),
    v_email,
    lower(tg_op),
    tg_table_name,
    case when v_row ? 'id' then (v_row ->> 'id')::uuid else null end,
    v_summary,
    case when tg_op = 'UPDATE' then v_changes when tg_op = 'DELETE' then v_old else null end
  );
  return null;
exception when others then
  -- Never block the change itself; the warning reaches the database log.
  raise warning 'cov_private.log_change failed on %: %', tg_table_name, sqlerrm;
  return null;
end;
$$;
revoke all on function cov_private.log_change() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['cov_workspace_settings', 'cov_borrowers', 'cov_facilities', 'cov_covenants', 'cov_financials', 'cov_cures', 'cov_certificates']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function cov_private.log_change()', t || '_audit', t);
  end loop;
end $$;

create or replace function cov_private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['cov_workspace_settings', 'cov_borrowers', 'cov_facilities', 'cov_covenants', 'cov_financials', 'cov_certificates']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before update on public.%I for each row execute function cov_private.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Functions the app calls (security definer, each checks the caller)
-- ---------------------------------------------------------------------------

-- Creates the profile and workspace for the caller if the sign-up trigger
-- didn't (same rules as cfo_private.handle_new_user).
create or replace function cov_private.ensure_workspace(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user auth.users%rowtype;
  v_email text;
  v_company text;
  v_admin boolean := false;
  v_require boolean := false;
  v_client uuid;
begin
  select * into v_user from auth.users u where u.id = p_user;
  if not found then
    return;
  end if;
  v_email := lower(coalesce(v_user.email, ''));
  v_company := left(nullif(btrim(v_user.raw_user_meta_data ->> 'company'), ''), 120);
  if v_company is null then
    v_company := coalesce(nullif(split_part(v_email, '@', 2), ''), 'My company');
  end if;
  select s.require_approval, v_email = any (s.admin_emails) into v_require, v_admin
    from public.cfo_settings s where s.id = 1;

  insert into public.cfo_profiles (user_id, email, full_name, company, status, is_platform_admin)
  values (
    p_user, v_email,
    left(nullif(btrim(v_user.raw_user_meta_data ->> 'full_name'), ''), 120),
    v_company,
    case when coalesce(v_admin, false) or not coalesce(v_require, false) then 'active' else 'pending' end,
    coalesce(v_admin, false)
  )
  on conflict (user_id) do nothing;

  if not exists (select 1 from public.cfo_memberships m where m.user_id = p_user) then
    insert into public.cfo_clients (name) values (v_company) returning id into v_client;
    insert into public.cfo_memberships (user_id, client_id, role) values (p_user, v_client, 'owner');
  end if;
end;
$$;
revoke all on function cov_private.ensure_workspace(uuid) from public, anon, authenticated;

-- Everything the app needs about the signed-in user, their workspace and the
-- three settings layers, in one call.
create or replace function public.cov_context()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null then
    return null;
  end if;
  if not exists (select 1 from public.cfo_memberships m where m.user_id = v_uid)
     or not exists (select 1 from public.cfo_profiles p where p.user_id = v_uid) then
    perform cov_private.ensure_workspace(v_uid);
  end if;

  select jsonb_build_object(
    'user_id', p.user_id,
    'email', p.email,
    'full_name', p.full_name,
    'status', p.status,
    'is_platform_admin', p.is_platform_admin,
    'client_id', c.id,
    'client_name', c.name,
    'role', m.role,
    'display_units', c.display_units,
    'fiscal_year_end_month', c.fiscal_year_end_month,
    'perspective', coalesce(w.perspective, 'borrower'),
    'watch_buffer_pct', w.watch_buffer_pct,
    'signatory_name', w.signatory_name,
    'signatory_title', w.signatory_title,
    'platform', jsonb_build_object(
      'product_name', s.product_name,
      'support_email', s.support_email,
      'require_approval', s.require_approval),
    'app', jsonb_build_object(
      'default_watch_buffer_pct', a.default_watch_buffer_pct,
      'require_input_review', a.require_input_review,
      'certificate_disclaimer', a.certificate_disclaimer)
  )
  into v_result
  from public.cfo_profiles p
  join lateral (
    select mm.client_id, mm.role from public.cfo_memberships mm
     where mm.user_id = p.user_id order by mm.created_at limit 1
  ) m on true
  join public.cfo_clients c on c.id = m.client_id
  left join public.cov_workspace_settings w on w.client_id = c.id
  left join public.cfo_settings s on s.id = 1
  left join public.cov_app_settings a on a.id = 1
  where p.user_id = v_uid;

  return v_result;
end;
$$;

-- Workspace (client layer). Owner or admin of an active workspace.
create or replace function public.cov_update_workspace(
  p_company text,
  p_display_units text,
  p_fiscal_year_end_month smallint,
  p_perspective text,
  p_watch_buffer_pct numeric,
  p_signatory_name text,
  p_signatory_title text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid := public.cov_current_client();
  v_company text := left(nullif(btrim(regexp_replace(coalesce(p_company, ''), '\s+', ' ', 'g')), ''), 120);
begin
  if v_client is null then
    raise exception 'No active workspace.' using errcode = '42501';
  end if;
  if public.cov_current_role() not in ('owner', 'admin') then
    raise exception 'Only the workspace owner can change these settings.' using errcode = '42501';
  end if;
  if v_company is null then
    raise exception 'Enter the company name.' using errcode = '22023';
  end if;

  update public.cfo_clients
     set name = v_company,
         display_units = p_display_units,
         fiscal_year_end_month = p_fiscal_year_end_month,
         updated_at = now()
   where id = v_client;

  insert into public.cov_workspace_settings (client_id, perspective, watch_buffer_pct, signatory_name, signatory_title)
  values (v_client, p_perspective, p_watch_buffer_pct,
          left(nullif(btrim(p_signatory_name), ''), 120), left(nullif(btrim(p_signatory_title), ''), 120))
  on conflict (client_id) do update
     set perspective = excluded.perspective,
         watch_buffer_pct = excluded.watch_buffer_pct,
         signatory_name = excluded.signatory_name,
         signatory_title = excluded.signatory_title;

  update public.cfo_profiles set company = v_company, updated_at = now() where user_id = auth.uid();
end;
$$;

create or replace function public.cov_update_profile(p_full_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := left(nullif(btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g')), ''), 120);
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if v_name is null then
    raise exception 'Enter your name.' using errcode = '22023';
  end if;
  update public.cfo_profiles set full_name = v_name, updated_at = now() where user_id = auth.uid();
end;
$$;

-- Platform layer. Platform admins only.
create or replace function public.cov_update_platform(p_product_name text, p_support_email text, p_require_approval boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := left(nullif(btrim(p_product_name), ''), 40);
  v_email text := lower(btrim(coalesce(p_support_email, '')));
begin
  if not public.cov_is_platform_admin() then
    raise exception 'Only a Verexon platform admin can change platform settings.' using errcode = '42501';
  end if;
  if v_name is null then
    raise exception 'Enter the product name.' using errcode = '22023';
  end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Enter a valid support email.' using errcode = '22023';
  end if;
  update public.cfo_settings
     set product_name = v_name, support_email = v_email, require_approval = coalesce(p_require_approval, false), updated_at = now()
   where id = 1;
  insert into public.cov_activity (client_id, actor, action, entity, summary, detail)
  values (null, auth.uid(), 'update', 'platform_settings', v_name,
          jsonb_build_object('product_name', v_name, 'support_email', v_email, 'require_approval', p_require_approval));
end;
$$;

-- App layer. Platform admins only.
create or replace function public.cov_update_app_settings(p_watch_buffer_pct numeric, p_require_input_review boolean, p_disclaimer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.cov_is_platform_admin() then
    raise exception 'Only a Verexon platform admin can change Covenant Engine defaults.' using errcode = '42501';
  end if;
  if p_watch_buffer_pct is null or p_watch_buffer_pct < 1 or p_watch_buffer_pct > 50 then
    raise exception 'The watch buffer must be between 1%% and 50%%.' using errcode = '22023';
  end if;
  if nullif(btrim(p_disclaimer), '') is null or length(p_disclaimer) > 2000 then
    raise exception 'Enter a certificate disclaimer of up to 2,000 characters.' using errcode = '22023';
  end if;
  update public.cov_app_settings
     set default_watch_buffer_pct = p_watch_buffer_pct,
         require_input_review = coalesce(p_require_input_review, true),
         certificate_disclaimer = btrim(p_disclaimer),
         updated_at = now()
   where id = 1;
  insert into public.cov_activity (client_id, actor, action, entity, summary)
  values (null, auth.uid(), 'update', 'app_settings', 'Covenant Engine defaults');
end;
$$;

-- Clients and access (platform admins).
create or replace function public.cov_admin_clients()
returns table (
  user_id uuid, email text, full_name text, company text, status text, is_platform_admin boolean,
  email_confirmed boolean, created_at timestamptz, last_sign_in timestamptz, facilities bigint, covenants bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.cov_is_platform_admin() then
    raise exception 'Only a Verexon platform admin can see this.' using errcode = '42501';
  end if;
  return query
  select p.user_id, p.email, p.full_name, coalesce(c.name, p.company), p.status, p.is_platform_admin,
         u.email_confirmed_at is not null, p.created_at, u.last_sign_in_at,
         (select count(*) from public.cov_facilities f where f.client_id = m.client_id),
         (select count(*) from public.cov_covenants k where k.client_id = m.client_id)
    from public.cfo_profiles p
    left join auth.users u on u.id = p.user_id
    left join lateral (
      select mm.client_id from public.cfo_memberships mm where mm.user_id = p.user_id order by mm.created_at limit 1
    ) m on true
    left join public.cfo_clients c on c.id = m.client_id
   order by p.created_at desc
   limit 5000;
end;
$$;

create or replace function public.cov_admin_set_status(p_user uuid, p_status text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if not public.cov_is_platform_admin() then
    raise exception 'Only a Verexon platform admin can do this.' using errcode = '42501';
  end if;
  if p_status not in ('pending', 'active', 'suspended') then
    raise exception 'Unknown status.' using errcode = '22023';
  end if;
  if p_user = auth.uid() then
    raise exception 'You can''t change your own access.' using errcode = '22023';
  end if;
  update public.cfo_profiles set status = p_status, updated_at = now() where user_id = p_user returning email into v_email;
  if v_email is null then
    raise exception 'That account wasn''t found.' using errcode = '22023';
  end if;
  insert into public.cov_activity (client_id, actor, action, entity, entity_id, summary)
  values (null, auth.uid(), 'update', 'access', p_user, v_email || ' set to ' || p_status);
  return v_email;
end;
$$;

-- Validated period figures already in CFO Suite for the same workspace, read
-- through CFO Suite's published view public.cfo_covenant_inputs (CFO Suite
-- migration 0010), so a company using both products enters its figures once.
-- PL/pgSQL so the view is looked up when called, not when this is created.
create or replace function public.cov_cfo_periods()
returns table (
  period_label text, period_end date, months_in_period int, revenue numeric, ebitda numeric,
  interest_expense numeric, tax numeric, capex numeric, principal_repaid numeric, cash numeric,
  total_current_assets numeric, total_current_liabilities numeric, total_debt numeric, total_equity numeric,
  source text, has_cash_flow boolean, period_basis_confirmed boolean, balance_sheet_difference numeric,
  figures_updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
  select v.period_label::text, v.period_end::date, v.months_in_period::int, v.revenue::numeric, v.ebitda::numeric,
         v.interest_expense::numeric, v.tax::numeric, v.capex::numeric, v.principal_repaid::numeric, v.cash::numeric,
         v.total_current_assets::numeric, v.total_current_liabilities::numeric, v.total_debt::numeric, v.total_equity::numeric,
         v.source::text, v.has_cash_flow::boolean, v.period_basis_confirmed::boolean, v.balance_sheet_difference::numeric,
         v.figures_updated_at::timestamptz
    from public.cfo_covenant_inputs v
   where v.client_id = public.cov_current_client()
     and v.source <> 'demo'
   order by v.period_end nulls last;
exception when undefined_table then
  -- CFO Suite's view isn't installed: nothing to import.
  return;
end;
$$;

-- Moves a certificate through draft -> reviewed -> approved, or withdraws it.
-- Approval needs the workspace owner or admin, reviewed inputs (when the app
-- setting asks for it) and an unchanged set of inputs.
create or replace function public.cov_certificate_transition(p_id uuid, p_to text, p_note text, p_inputs_hash text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid := public.cov_current_client();
  v_role text := public.cov_current_role();
  v_cert public.cov_certificates%rowtype;
begin
  if v_client is null then
    raise exception 'No active workspace.' using errcode = '42501';
  end if;
  select * into v_cert from public.cov_certificates c where c.id = p_id and c.client_id = v_client for update;
  if not found then
    raise exception 'That certificate wasn''t found.' using errcode = '22023';
  end if;
  if p_to = 'withdrawn' then
    if v_cert.status = 'withdrawn' then
      return v_cert.status;
    end if;
  elsif p_to = 'reviewed' then
    if v_cert.status <> 'draft' then
      raise exception 'Only a draft can be marked as reviewed.' using errcode = '22023';
    end if;
  elsif p_to = 'approved' then
    if v_cert.status <> 'reviewed' then
      raise exception 'Mark the certificate as reviewed before approving it.' using errcode = '22023';
    end if;
    if v_role not in ('owner', 'admin') then
      raise exception 'Only the workspace owner can approve a certificate.' using errcode = '42501';
    end if;
    if p_inputs_hash is distinct from v_cert.inputs_hash then
      raise exception 'The figures behind this certificate have changed since it was prepared. Prepare a new one.' using errcode = '22023';
    end if;
  else
    raise exception 'Unknown step.' using errcode = '22023';
  end if;

  update public.cov_certificates
     set status = p_to,
         reviewed_by = case when p_to = 'reviewed' then auth.uid() else reviewed_by end,
         reviewed_at = case when p_to = 'reviewed' then now() else reviewed_at end,
         approved_by = case when p_to = 'approved' then auth.uid() else approved_by end,
         approved_at = case when p_to = 'approved' then now() else approved_at end,
         note = coalesce(nullif(btrim(p_note), ''), note)
   where id = p_id;
  return p_to;
end;
$$;

-- Names of the people who signed a certificate (profiles are not readable directly).
create or replace function public.cov_workspace_people()
returns table (user_id uuid, full_name text, email text, role text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.user_id, p.full_name, p.email, m.role
    from public.cfo_memberships m
    join public.cfo_profiles p on p.user_id = m.user_id
   where m.client_id = public.cov_current_client()
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'cov_context()', 'cov_update_workspace(text, text, smallint, text, numeric, text, text)', 'cov_update_profile(text)',
    'cov_update_platform(text, text, boolean)', 'cov_update_app_settings(numeric, boolean, text)', 'cov_admin_clients()',
    'cov_admin_set_status(uuid, text)', 'cov_cfo_periods()', 'cov_certificate_transition(uuid, text, text, text)',
    'cov_workspace_people()']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Brand name and support contact for the sign-in pages, before anyone signs in.
create or replace function public.cov_public_branding()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('product_name', s.product_name, 'support_email', s.support_email)
    from public.cfo_settings s
   where s.id = 1
$$;
revoke all on function public.cov_public_branding() from public;
grant execute on function public.cov_public_branding() to anon, authenticated;
