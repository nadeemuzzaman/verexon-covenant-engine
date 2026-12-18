-- cov_0003: Covenant release (feature log F12, F13, I08).
--
--   F12  Agreement EBITDA definitions (permitted add-backs, caps, cash netting)
--        and itemised adjustments per period, for a reported-to-covenant bridge.
--   F13  Saved forecast scenarios, forecast projected periods and draft
--        forward certificates.
--   I08  Lender access to a facility, certificate submission to the lender,
--        the lender's acceptance or return, and a shared message trail.
--
-- Additive. Tables stay in public with the cov_ prefix, like cov_0001 and
-- cov_0002, so that the later move of every Covenant Engine table into schema
-- `cov` is one migration. Nothing here reads or writes another suite's tables
-- except the shared identity tables (cfo_memberships, cfo_profiles, cfo_clients)
-- that cov_0001 already uses for sign-in.

-- ---------------------------------------------------------------------------
-- F12: EBITDA definitions and itemised adjustments
-- ---------------------------------------------------------------------------

create table if not exists public.cov_definitions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default public.cov_current_client() references public.cfo_clients(id) on delete cascade,
  facility_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 120),
  clause_reference text check (clause_reference is null or length(clause_reference) <= 120),
  definition_text text check (definition_text is null or length(definition_text) <= 4000),
  cap_pct numeric check (cap_pct is null or (cap_pct > 0 and cap_pct < 100)),
  cap_basis text not null default 'reported' check (cap_basis in ('reported', 'adjusted')),
  cap_amount numeric check (cap_amount is null or cap_amount >= 0),
  category_rules jsonb not null default '{}'::jsonb check (jsonb_typeof(category_rules) = 'object'),
  cash_netting_cap numeric check (cash_netting_cap is null or cash_netting_cap >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, id),
  foreign key (client_id, facility_id) references public.cov_facilities(client_id, id) on delete cascade
);
create index if not exists cov_definitions_client_facility_idx on public.cov_definitions (client_id, facility_id);

alter table public.cov_covenants add column if not exists definition_id uuid;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'cov_covenants_definition_fk') then
    alter table public.cov_covenants
      add constraint cov_covenants_definition_fk foreign key (client_id, definition_id)
      references public.cov_definitions(client_id, id) on delete set null (definition_id);
  end if;
end $$;
create index if not exists cov_covenants_client_definition_idx on public.cov_covenants (client_id, definition_id);

create table if not exists public.cov_adjustments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default public.cov_current_client() references public.cfo_clients(id) on delete cascade,
  financial_id uuid not null,
  category text not null check (category in (
    'restructuring', 'transaction_costs', 'one_off_items', 'non_cash_items',
    'run_rate_synergies', 'pro_forma_acquisitions', 'other')),
  amount numeric not null check (amount <> 0),
  description text not null check (length(btrim(description)) between 1 and 300),
  evidence text check (evidence is null or length(evidence) <= 300),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (client_id, financial_id) references public.cov_financials(client_id, id) on delete cascade
);
create index if not exists cov_adjustments_client_financial_idx on public.cov_adjustments (client_id, financial_id);

-- ---------------------------------------------------------------------------
-- F13: forecast scenarios, forecast periods, forward certificates
-- ---------------------------------------------------------------------------

create table if not exists public.cov_scenarios (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default public.cov_current_client() references public.cfo_clients(id) on delete cascade,
  borrower_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 80),
  drivers jsonb not null check (jsonb_typeof(drivers) = 'object'),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, id),
  foreign key (client_id, borrower_id) references public.cov_borrowers(client_id, id) on delete cascade
);
create index if not exists cov_scenarios_client_borrower_idx on public.cov_scenarios (client_id, borrower_id);

alter table public.cov_financials drop constraint if exists cov_financials_source_check;
alter table public.cov_financials add constraint cov_financials_source_check
  check (source in ('manual', 'upload', 'cfo_suite', 'sample', 'forecast'));
alter table public.cov_financials drop constraint if exists cov_financials_forecast_is_projection;
alter table public.cov_financials add constraint cov_financials_forecast_is_projection
  check (source <> 'forecast' or is_projection);

-- A forward certificate is a forecast statement, never a compliance
-- certificate: it stays a draft (or is withdrawn) and is never sent to a lender.
alter table public.cov_certificates add column if not exists kind text not null default 'compliance';
alter table public.cov_certificates drop constraint if exists cov_certificates_kind_check;
alter table public.cov_certificates add constraint cov_certificates_kind_check
  check (kind in ('compliance', 'forecast') and (kind = 'compliance' or status in ('draft', 'withdrawn')));
drop index if exists public.cov_certificates_live_idx;
create unique index if not exists cov_certificates_live_kind_idx
  on public.cov_certificates (facility_id, test_date, kind) where status <> 'withdrawn';

-- ---------------------------------------------------------------------------
-- I08: lender access, submission, lender decision, shared messages
-- ---------------------------------------------------------------------------

create table if not exists public.cov_lender_access (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default public.cov_current_client() references public.cfo_clients(id) on delete cascade,
  facility_id uuid not null,
  lender_email text not null check (lender_email = lower(btrim(lender_email)) and lender_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(lender_email) <= 254),
  lender_user_id uuid,
  status text not null default 'invited' check (status in ('invited', 'active', 'revoked', 'declined')),
  invited_by uuid default auth.uid(),
  invited_at timestamptz not null default now(),
  responded_at timestamptz,
  revoked_at timestamptz,
  note text check (note is null or length(note) <= 500),
  updated_at timestamptz not null default now(),
  foreign key (client_id, facility_id) references public.cov_facilities(client_id, id) on delete cascade
);
create unique index if not exists cov_lender_access_open_idx
  on public.cov_lender_access (facility_id, lender_email) where status in ('invited', 'active');
create index if not exists cov_lender_access_client_facility_idx on public.cov_lender_access (client_id, facility_id);
create index if not exists cov_lender_access_email_idx on public.cov_lender_access (lender_email) where status in ('invited', 'active');
create index if not exists cov_lender_access_user_idx on public.cov_lender_access (lender_user_id) where status = 'active';

alter table public.cov_certificates add column if not exists submitted_at timestamptz;
alter table public.cov_certificates add column if not exists submitted_by uuid;
alter table public.cov_certificates add column if not exists lender_status text;
alter table public.cov_certificates add column if not exists lender_decided_by uuid;
alter table public.cov_certificates add column if not exists lender_decided_at timestamptz;
alter table public.cov_certificates add column if not exists lender_note text;
alter table public.cov_certificates drop constraint if exists cov_certificates_lender_status_check;
alter table public.cov_certificates add constraint cov_certificates_lender_status_check
  check ((lender_status is null or lender_status in ('pending', 'accepted', 'returned'))
     and (lender_note is null or length(lender_note) <= 2000)
     and (submitted_at is null or kind = 'compliance'));

create table if not exists public.cov_certificate_messages (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.cfo_clients(id) on delete cascade,
  certificate_id uuid not null references public.cov_certificates(id) on delete cascade,
  author uuid,
  author_email text,
  side text not null check (side in ('borrower', 'lender')),
  body text not null check (length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists cov_certificate_messages_cert_idx on public.cov_certificate_messages (certificate_id, created_at);
create index if not exists cov_certificate_messages_client_idx on public.cov_certificate_messages (client_id);

-- ---------------------------------------------------------------------------
-- Row level security, audit and updated_at for the new tables
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['cov_definitions', 'cov_adjustments', 'cov_scenarios', 'cov_lender_access', 'cov_certificate_messages']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
  foreach t in array array['cov_definitions', 'cov_adjustments', 'cov_scenarios', 'cov_lender_access']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_workspace', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (client_id = (select public.cov_current_client())) with check (client_id = (select public.cov_current_client()))',
      t || '_workspace', t);
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function cov_private.log_change()', t || '_audit', t);
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before update on public.%I for each row execute function cov_private.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

grant select, insert, update, delete on public.cov_definitions, public.cov_adjustments, public.cov_scenarios to authenticated;
-- Lender access changes status only through the functions below.
grant select, insert on public.cov_lender_access to authenticated;
drop policy if exists cov_lender_access_insert_invited on public.cov_lender_access;
create policy cov_lender_access_insert_invited on public.cov_lender_access as restrictive for insert to authenticated
  with check (status = 'invited' and lender_user_id is null and invited_by = auth.uid()
              and (select public.cov_current_role()) in ('owner', 'admin'));

-- Messages: the borrower workspace reads its own; both sides write through cov_certificate_message().
grant select on public.cov_certificate_messages to authenticated;
drop policy if exists cov_certificate_messages_workspace on public.cov_certificate_messages;
create policy cov_certificate_messages_workspace on public.cov_certificate_messages for select to authenticated
  using (client_id = (select public.cov_current_client()));

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- The caller's confirmed email, lower case, or null.
create or replace function cov_private.caller_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(u.email) from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null
$$;
revoke all on function cov_private.caller_email() from public, anon, authenticated;

-- True when the caller has active lender access to the facility.
create or replace function cov_private.lender_can_see(p_facility uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.cov_lender_access a
     where a.facility_id = p_facility and a.status = 'active' and a.lender_user_id = auth.uid()
       and a.lender_email = cov_private.caller_email())
$$;
revoke all on function cov_private.lender_can_see(uuid) from public, anon, authenticated;

create or replace function cov_private.record(p_client uuid, p_action text, p_entity text, p_id uuid, p_summary text, p_detail jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.cov_activity (client_id, actor, actor_email, action, entity, entity_id, summary, detail)
  values (p_client, auth.uid(), cov_private.caller_email(), p_action, p_entity, p_id, p_summary, p_detail)
$$;
revoke all on function cov_private.record(uuid, text, text, uuid, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Certificate workflow: forecast certificates stay drafts
-- ---------------------------------------------------------------------------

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
  v_team boolean;
begin
  if v_client is null then
    raise exception 'No active workspace.' using errcode = '42501';
  end if;
  select * into v_cert from public.cov_certificates c where c.id = p_id and c.client_id = v_client for update;
  if not found then
    raise exception 'That certificate wasn''t found.' using errcode = '22023';
  end if;
  select count(*) > 1 into v_team from public.cfo_memberships m where m.client_id = v_client;

  if v_cert.kind = 'forecast' and p_to <> 'withdrawn' then
    raise exception 'A forward certificate is a forecast. It stays a draft and is never approved or sent.' using errcode = '22023';
  end if;

  if p_to = 'withdrawn' then
    if v_cert.status = 'withdrawn' then
      return v_cert.status;
    end if;
    if v_cert.status = 'approved' and v_role not in ('owner', 'admin') then
      raise exception 'Only the workspace owner can withdraw an approved certificate.' using errcode = '42501';
    end if;
  elsif p_to = 'reviewed' then
    if v_cert.status <> 'draft' then
      raise exception 'Only a draft can be marked as reviewed.' using errcode = '22023';
    end if;
    if v_team and v_cert.prepared_by = auth.uid() then
      raise exception 'Another member of the workspace should review a certificate you prepared.' using errcode = '42501';
    end if;
    if p_inputs_hash is distinct from v_cert.inputs_hash then
      raise exception 'The figures behind this certificate have changed since it was prepared. Prepare a new one.' using errcode = '22023';
    end if;
  elsif p_to = 'approved' then
    if v_cert.status <> 'reviewed' then
      raise exception 'Mark the certificate as reviewed before approving it.' using errcode = '22023';
    end if;
    if v_role not in ('owner', 'admin') then
      raise exception 'Only the workspace owner can approve a certificate.' using errcode = '42501';
    end if;
    if v_team and v_cert.reviewed_by = auth.uid() then
      raise exception 'The person who reviewed a certificate can''t also approve it.' using errcode = '42501';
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
revoke all on function public.cov_certificate_transition(uuid, text, text, text) from public, anon;
grant execute on function public.cov_certificate_transition(uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- I08: borrower side
-- ---------------------------------------------------------------------------

-- Ends a lender's access to a facility (owner or admin).
create or replace function public.cov_lender_access_revoke(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid := public.cov_current_client();
begin
  if v_client is null or public.cov_current_role() not in ('owner', 'admin') then
    raise exception 'Only the workspace owner can change lender access.' using errcode = '42501';
  end if;
  update public.cov_lender_access
     set status = 'revoked', revoked_at = now()
   where id = p_id and client_id = v_client and status in ('invited', 'active');
  if not found then
    raise exception 'That lender access wasn''t found or has already ended.' using errcode = '22023';
  end if;
end;
$$;

-- Sends an approved compliance certificate to the facility's lender.
create or replace function public.cov_certificate_submit(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid := public.cov_current_client();
  v_cert public.cov_certificates%rowtype;
begin
  if v_client is null or public.cov_current_role() not in ('owner', 'admin') then
    raise exception 'Only the workspace owner can send a certificate to the lender.' using errcode = '42501';
  end if;
  select * into v_cert from public.cov_certificates c where c.id = p_id and c.client_id = v_client for update;
  if not found then
    raise exception 'That certificate wasn''t found.' using errcode = '22023';
  end if;
  if v_cert.kind <> 'compliance' or v_cert.status <> 'approved' then
    raise exception 'Only an approved compliance certificate can be sent to the lender.' using errcode = '22023';
  end if;
  if v_cert.submitted_at is not null then
    raise exception 'This certificate has already been sent to the lender.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.cov_lender_access a where a.facility_id = v_cert.facility_id and a.status = 'active') then
    raise exception 'No lender has accepted access to this facility yet. Invite the lender from the facility page first.' using errcode = '22023';
  end if;
  update public.cov_certificates
     set submitted_at = now(), submitted_by = auth.uid(), lender_status = 'pending'
   where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- I08: lender side (the lender is not a member of the borrower's workspace)
-- ---------------------------------------------------------------------------

-- Invitations waiting for the caller's confirmed email.
create or replace function public.cov_lender_invitations()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id,
           'facility', f.name,
           'lender', f.lender,
           'borrower', b.name,
           'workspace', c.name,
           'invited_at', a.invited_at,
           'invited_by', (select p.email from public.cfo_profiles p where p.user_id = a.invited_by),
           'note', a.note) order by a.invited_at desc), '[]'::jsonb)
    from public.cov_lender_access a
    join public.cov_facilities f on f.id = a.facility_id
    join public.cov_borrowers b on b.id = f.borrower_id
    join public.cfo_clients c on c.id = a.client_id
   where a.status = 'invited' and a.lender_email = cov_private.caller_email()
$$;

create or replace function public.cov_lender_respond(p_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := cov_private.caller_email();
  v_row public.cov_lender_access%rowtype;
begin
  if auth.uid() is null or v_email is null then
    raise exception 'Sign in with a confirmed email first.' using errcode = '42501';
  end if;
  update public.cov_lender_access
     set status = case when p_accept then 'active' else 'declined' end,
         lender_user_id = case when p_accept then auth.uid() else null end,
         responded_at = now()
   where id = p_id and status = 'invited' and lender_email = v_email
  returning * into v_row;
  if not found then
    raise exception 'That invitation wasn''t found. It may have been withdrawn.' using errcode = '22023';
  end if;
  perform cov_private.record(v_row.client_id, case when p_accept then 'lender_accepted_access' else 'lender_declined_access' end,
    'cov_lender_access', v_row.id, v_email, null);
end;
$$;

-- Facilities shared with the caller and the certificates sent on each.
create or replace function public.cov_lender_overview()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'access_id', a.id,
           'facility_id', f.id,
           'facility', f.name,
           'lender', f.lender,
           'facility_type', f.facility_type,
           'outstanding', f.outstanding,
           'maturity_date', f.maturity_date,
           'borrower', b.name,
           'workspace', c.name,
           'since', a.responded_at,
           'certificates', (
             select coalesce(jsonb_agg(jsonb_build_object(
                      'id', x.id, 'test_date', x.test_date, 'status', x.status,
                      'lender_status', x.lender_status, 'submitted_at', x.submitted_at,
                      'lender_decided_at', x.lender_decided_at,
                      'results', (select coalesce(jsonb_agg(jsonb_build_object('label', r ->> 'label', 'status', r ->> 'status')), '[]'::jsonb)
                                    from jsonb_array_elements(x.snapshot -> 'results') r))
                      order by x.test_date desc), '[]'::jsonb)
               from public.cov_certificates x
              where x.facility_id = f.id and x.submitted_at is not null)
         ) order by b.name, f.name), '[]'::jsonb)
    from public.cov_lender_access a
    join public.cov_facilities f on f.id = a.facility_id
    join public.cov_borrowers b on b.id = f.borrower_id
    join public.cfo_clients c on c.id = a.client_id
   where a.status = 'active' and a.lender_user_id = auth.uid() and a.lender_email = cov_private.caller_email()
$$;

-- One certificate as the lender sees it, with its message and audit trail.
create or replace function public.cov_lender_certificate(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cert public.cov_certificates%rowtype;
begin
  select * into v_cert from public.cov_certificates c where c.id = p_id and c.submitted_at is not null;
  if not found or not cov_private.lender_can_see(v_cert.facility_id) then
    raise exception 'That certificate wasn''t found or isn''t shared with you.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'id', v_cert.id,
    'facility_id', v_cert.facility_id,
    'test_date', v_cert.test_date,
    'status', v_cert.status,
    'snapshot', v_cert.snapshot,
    'approved_at', v_cert.approved_at,
    'submitted_at', v_cert.submitted_at,
    'lender_status', v_cert.lender_status,
    'lender_decided_at', v_cert.lender_decided_at,
    'lender_note', v_cert.lender_note,
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('side', m.side, 'author', m.author_email, 'body', m.body, 'at', m.created_at) order by m.created_at), '[]'::jsonb)
                   from public.cov_certificate_messages m where m.certificate_id = v_cert.id),
    'trail', (select coalesce(jsonb_agg(jsonb_build_object('action', l.action, 'by', l.actor_email, 'at', l.created_at, 'detail', l.detail) order by l.created_at), '[]'::jsonb)
                from public.cov_activity l
               where l.entity_id = v_cert.id and l.entity = 'cov_certificates' and l.client_id = v_cert.client_id
                 and (l.action = 'insert' or (l.action = 'update' and l.detail ?| array['status', 'lender_status'])))
  );
end;
$$;

-- The lender accepts the certificate or returns it with a reason.
create or replace function public.cov_lender_decide(p_id uuid, p_decision text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cert public.cov_certificates%rowtype;
begin
  if p_decision not in ('accepted', 'returned') then
    raise exception 'Unknown decision.' using errcode = '22023';
  end if;
  select * into v_cert from public.cov_certificates c where c.id = p_id and c.submitted_at is not null for update;
  if not found or not cov_private.lender_can_see(v_cert.facility_id) then
    raise exception 'That certificate wasn''t found or isn''t shared with you.' using errcode = '42501';
  end if;
  if v_cert.status <> 'approved' then
    raise exception 'The borrower has withdrawn this certificate.' using errcode = '22023';
  end if;
  if v_cert.lender_status <> 'pending' then
    raise exception 'This certificate has already been %.', v_cert.lender_status using errcode = '22023';
  end if;
  if p_decision = 'returned' and nullif(btrim(p_note), '') is null then
    raise exception 'Say why the certificate is being returned, so the borrower can fix it.' using errcode = '22023';
  end if;
  update public.cov_certificates
     set lender_status = p_decision, lender_decided_by = auth.uid(), lender_decided_at = now(),
         lender_note = nullif(btrim(p_note), '')
   where id = p_id;
end;
$$;

-- Adds a message to a certificate's shared trail, from either side.
create or replace function public.cov_certificate_message(p_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cert public.cov_certificates%rowtype;
  v_side text;
begin
  if nullif(btrim(p_body), '') is null or length(p_body) > 2000 then
    raise exception 'Write a message of up to 2,000 characters.' using errcode = '22023';
  end if;
  select * into v_cert from public.cov_certificates c where c.id = p_id;
  if not found then
    raise exception 'That certificate wasn''t found.' using errcode = '22023';
  end if;
  if v_cert.client_id = public.cov_current_client() then
    v_side := 'borrower';
  elsif v_cert.submitted_at is not null and cov_private.lender_can_see(v_cert.facility_id) then
    v_side := 'lender';
  else
    raise exception 'That certificate isn''t shared with you.' using errcode = '42501';
  end if;
  if v_cert.submitted_at is null then
    raise exception 'Messages open once the certificate has been sent to the lender.' using errcode = '22023';
  end if;
  insert into public.cov_certificate_messages (client_id, certificate_id, author, author_email, side, body)
  values (v_cert.client_id, v_cert.id, auth.uid(), cov_private.caller_email(), v_side, btrim(p_body));
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'cov_lender_access_revoke(uuid)', 'cov_certificate_submit(uuid)', 'cov_lender_invitations()',
    'cov_lender_respond(uuid, boolean)', 'cov_lender_overview()', 'cov_lender_certificate(uuid)',
    'cov_lender_decide(uuid, text, text)', 'cov_certificate_message(uuid, text)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
