-- cov_0018: certificate integrity and sample-data controls (independent audit,
-- 23 Dec 2026: COV-02, COV-03, COV-04, and COV-15 in part).
--
-- COV-03  A workspace member could write certificate rows directly through the
--         API: forged results that pass approval, drafts with submitted_* or
--         lender_* filled in (shown in the lender's portal without approval),
--         and financial inputs carrying a forged reviewer or a forged
--         "CFO Suite" source (which grades the figures as documented).
--         Now:
--         * Members have SELECT only on cov_certificates. A certificate is
--           prepared with cov_certificate_prepare() and a draft deleted with
--           cov_certificate_delete_draft(); both set every workflow field
--           themselves (status draft, prepared_by = caller, prepared_at = now,
--           reviewed_*, approved_*, submitted_* and lender_* empty).
--         * cov_certificate_transition() takes the freshly recalculated
--           snapshot (p_snapshot) at review and approval and refuses when its
--           results, periods, facility or test date differ from the stored
--           snapshot. A forged snapshot can no longer be approved.
--         * Every lender function (overview, certificate, decide, message)
--           shows a certificate only when it is a compliance certificate that
--           was approved and sent.
--         * cov_financials: on a direct write from the API, the reviewer is
--           never taken from the caller (review only through
--           cov_financials_review(), recorded as the caller); created_by is
--           the caller; data-quality flags and source detail can't be changed
--           without changing the figures; "sample" figures are allowed only
--           under a sample borrower; "CFO Suite" figures must match the CFO
--           Suite period they claim to come from, with its warnings.
-- COV-04  A member could mark real data as sample and then delete it with
--         everything under it. Now is_sample can't be changed after a row is
--         created (the app never changes it), and deleting a facility that is
--         not sample data, directly or through its borrower, needs the owner
--         or an admin and is refused while it has approved or sent compliance
--         certificates (COV-15: they are part of the record).
-- COV-02  cov_covenants.cure_type: how the agreement applies an equity cure
--         to a leverage covenant ('ebitda' deemed EBITDA, the existing
--         treatment and the default; 'debt' applied to reduce net debt).
--
-- Deploy with the matching app release: the app now prepares, deletes and
-- signs off certificates through these functions. Drafts and reviewed
-- certificates prepared before this release must be prepared again.
--
-- WRITTEN, NOT APPLIED on production (needs Nadeem's yes).
-- Down: supabase/rollback/cov_0018_down.sql.

begin;

-- ---------------------------------------------------------------------------
-- COV-02: cure type per covenant
-- ---------------------------------------------------------------------------

alter table cov.cov_covenants add column if not exists cure_type text not null default 'ebitda';
alter table cov.cov_covenants drop constraint if exists cov_covenants_cure_type_check;
alter table cov.cov_covenants add constraint cov_covenants_cure_type_check check (cure_type in ('ebitda', 'debt'));
comment on column cov.cov_covenants.cure_type is
  'How the agreement applies an equity cure to a leverage covenant: ebitda (deemed EBITDA of the tested quarter, counts in later LTM tests) or debt (reduces net debt for that test only).';

-- ---------------------------------------------------------------------------
-- COV-03: certificates are written only through definer functions
-- ---------------------------------------------------------------------------

revoke insert, update, delete on cov.cov_certificates from authenticated, anon;

-- Prepares a draft certificate (compliance or forward) for a facility of the
-- caller's workspace. Every workflow field is set here, never by the caller.
-- A new forward certificate replaces the earlier forward draft for the date.
create or replace function cov.cov_certificate_prepare(p_facility uuid, p_test_date date, p_kind text, p_snapshot jsonb, p_inputs_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid := cov.cov_current_client();
  v_role text := cov.cov_current_role();
  v_id uuid;
begin
  if v_client is null or v_role is null then
    raise exception 'No active workspace.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('compliance', 'forecast') then
    raise exception 'Unknown certificate kind.' using errcode = '22023';
  end if;
  if not exists (select 1 from cov.cov_facilities f where f.id = p_facility and f.client_id = v_client) then
    raise exception 'That facility wasn''t found.' using errcode = '22023';
  end if;
  if p_inputs_hash is null or p_inputs_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'The certificate fingerprint is missing.' using errcode = '22023';
  end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object' or jsonb_typeof(p_snapshot -> 'results') <> 'array'
     or (p_snapshot ->> 'testDate') is distinct from p_test_date::text then
    raise exception 'The certificate figures don''t match the test date.' using errcode = '22023';
  end if;
  if p_kind = 'forecast' then
    delete from cov.cov_certificates c
     where c.client_id = v_client and c.facility_id = p_facility and c.test_date = p_test_date
       and c.kind = 'forecast' and c.status = 'draft';
  end if;
  insert into cov.cov_certificates (client_id, facility_id, test_date, kind, status, snapshot, inputs_hash, prepared_by, prepared_at)
  values (v_client, p_facility, p_test_date, p_kind, 'draft', p_snapshot, p_inputs_hash, auth.uid(), now())
  returning id into v_id;
  return v_id;
end;
$$;

-- Deletes a draft: its preparer, or the owner or an admin. Returns false when
-- the certificate is not (or no longer) a draft of the caller's workspace.
create or replace function cov.cov_certificate_delete_draft(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid := cov.cov_current_client();
  v_role text := cov.cov_current_role();
  v_cert cov.cov_certificates%rowtype;
begin
  if v_client is null or v_role is null then
    raise exception 'No active workspace.' using errcode = '42501';
  end if;
  select * into v_cert from cov.cov_certificates c where c.id = p_id and c.client_id = v_client for update;
  if not found or v_cert.status <> 'draft' then
    return false;
  end if;
  if v_cert.prepared_by is distinct from auth.uid() and v_role not in ('owner', 'admin') then
    raise exception 'Only the person who prepared this draft, the owner or an admin can delete it.' using errcode = '42501';
  end if;
  delete from cov.cov_certificates c where c.id = p_id;
  return true;
end;
$$;

-- Review and approval now also compare the stored snapshot with a fresh
-- calculation (p_snapshot), not only the input fingerprint.
drop function if exists cov.cov_certificate_transition(uuid, text, text, text);
create or replace function cov.cov_certificate_transition(p_id uuid, p_to text, p_note text, p_inputs_hash text, p_snapshot jsonb default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid := cov.cov_current_client();
  v_role text := cov.cov_current_role();
  v_cert cov.cov_certificates%rowtype;
  v_team boolean;
begin
  if v_client is null then
    raise exception 'No active workspace.' using errcode = '42501';
  end if;
  select * into v_cert from cov.cov_certificates c where c.id = p_id and c.client_id = v_client for update;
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
  elsif p_to in ('reviewed', 'approved') then
    if p_to = 'reviewed' then
      if v_cert.status <> 'draft' then
        raise exception 'Only a draft can be marked as reviewed.' using errcode = '22023';
      end if;
      if v_team and v_cert.prepared_by = auth.uid() then
        raise exception 'Another member of the workspace should review a certificate you prepared.' using errcode = '42501';
      end if;
    else
      if v_cert.status <> 'reviewed' then
        raise exception 'Mark the certificate as reviewed before approving it.' using errcode = '22023';
      end if;
      if v_role not in ('owner', 'admin') then
        raise exception 'Only the workspace owner can approve a certificate.' using errcode = '42501';
      end if;
      if v_team and v_cert.reviewed_by = auth.uid() then
        raise exception 'The person who reviewed a certificate can''t also approve it.' using errcode = '42501';
      end if;
    end if;
    if p_inputs_hash is distinct from v_cert.inputs_hash then
      raise exception 'The figures behind this certificate have changed since it was prepared. Prepare a new one.' using errcode = '22023';
    end if;
    -- COV-03: the stored results must be exactly what the engine gives now.
    if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object'
       or (v_cert.snapshot -> 'results') is distinct from (p_snapshot -> 'results')
       or (v_cert.snapshot -> 'periods') is distinct from (p_snapshot -> 'periods')
       or (v_cert.snapshot -> 'facility') is distinct from (p_snapshot -> 'facility')
       or (v_cert.snapshot -> 'testDate') is distinct from (p_snapshot -> 'testDate') then
      raise exception 'The results on this certificate don''t match a fresh calculation of its figures. Withdraw it and prepare a new one.' using errcode = '22023';
    end if;
  else
    raise exception 'Unknown step.' using errcode = '22023';
  end if;

  update cov.cov_certificates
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

-- Lender side: only compliance certificates that were approved and sent.
create or replace function cov.cov_lender_overview()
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
               from cov.cov_certificates x
              where x.facility_id = f.id and x.submitted_at is not null
                and x.kind = 'compliance' and x.approved_at is not null and x.approved_by is not null)
         ) order by b.name, f.name), '[]'::jsonb)
    from cov.cov_lender_access a
    join cov.cov_facilities f on f.id = a.facility_id
    join cov.cov_borrowers b on b.id = f.borrower_id
    join public.cfo_clients c on c.id = a.client_id
   where a.status = 'active' and a.lender_user_id = auth.uid() and a.lender_email = cov_private.caller_email()
$$;

-- Same body as cov_0016 (status-only trail), with the approved-and-sent gate.
create or replace function cov.cov_lender_certificate(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_cert cov.cov_certificates%rowtype;
begin
  select * into v_cert from cov.cov_certificates c
   where c.id = p_id and c.submitted_at is not null
     and c.kind = 'compliance' and c.approved_at is not null and c.approved_by is not null;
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
                   from cov.cov_certificate_messages m where m.certificate_id = v_cert.id),
    'trail', (select coalesce(jsonb_agg(jsonb_build_object(
                       'action', l.action,
                       'by', l.actor_email,
                       'at', l.created_at,
                       'detail', case when l.detail is null then null
                                      else jsonb_strip_nulls(jsonb_build_object(
                                             'status', case when l.detail ? 'status' then jsonb_build_object('to', l.detail -> 'status' -> 'to') end,
                                             'lender_status', case when l.detail ? 'lender_status' then jsonb_build_object('to', l.detail -> 'lender_status' -> 'to') end)) end)
                     order by l.created_at), '[]'::jsonb)
                from cov.cov_activity l
               where l.entity_id = v_cert.id and l.entity = 'cov_certificates' and l.client_id = v_cert.client_id
                 and (l.action = 'insert' or (l.action = 'update' and l.detail ?| array['status', 'lender_status'])))
  );
end;
$function$;

create or replace function cov.cov_lender_decide(p_id uuid, p_decision text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cert cov.cov_certificates%rowtype;
begin
  if p_decision not in ('accepted', 'returned') then
    raise exception 'Unknown decision.' using errcode = '22023';
  end if;
  select * into v_cert from cov.cov_certificates c
   where c.id = p_id and c.submitted_at is not null
     and c.kind = 'compliance' and c.approved_at is not null and c.approved_by is not null
   for update;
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
  update cov.cov_certificates
     set lender_status = p_decision, lender_decided_by = auth.uid(), lender_decided_at = now(),
         lender_note = nullif(btrim(p_note), '')
   where id = p_id;
end;
$$;

create or replace function cov.cov_certificate_message(p_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cert cov.cov_certificates%rowtype;
  v_side text;
  v_sent boolean;
begin
  if nullif(btrim(p_body), '') is null or length(p_body) > 2000 then
    raise exception 'Write a message of up to 2,000 characters.' using errcode = '22023';
  end if;
  select * into v_cert from cov.cov_certificates c where c.id = p_id;
  if not found then
    raise exception 'That certificate wasn''t found.' using errcode = '22023';
  end if;
  v_sent := v_cert.submitted_at is not null and v_cert.kind = 'compliance'
            and v_cert.approved_at is not null and v_cert.approved_by is not null;
  if v_cert.client_id = cov.cov_current_client() then
    v_side := 'borrower';
  elsif v_sent and cov_private.lender_can_see(v_cert.facility_id) then
    v_side := 'lender';
  else
    raise exception 'That certificate isn''t shared with you.' using errcode = '42501';
  end if;
  if not v_sent then
    raise exception 'Messages open once the certificate has been sent to the lender.' using errcode = '22023';
  end if;
  insert into cov.cov_certificate_messages (client_id, certificate_id, author, author_email, side, body)
  values (v_cert.client_id, v_cert.id, auth.uid(), cov_private.caller_email(), v_side, btrim(p_body));
end;
$$;

-- ---------------------------------------------------------------------------
-- COV-03: financial inputs keep their provenance and review honest
-- ---------------------------------------------------------------------------

-- Direct writes from the API (current_user authenticated or anon). Writes made
-- inside a definer function (current_user is its owner) are not touched.
-- Runs as the caller (invoker), so it reads CFO Suite only through
-- cov_cfo_periods() and cov_cfo_books_currency(), which check the workspace.
create or replace function cov_private.guard_financials()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_material boolean;
  v record;
  v_cur jsonb;
  v_rate numeric;
  v_usd boolean;
  v_bad text[];
  v_missing text[] := '{}';
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    v_material := true;
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    v_material := (new.borrower_id, new.period_end, new.period_months, new.is_projection, new.source,
                   new.revenue, new.ebitda, new.ebitda_addbacks, new.interest_expense, new.scheduled_principal,
                   new.lease_payments, new.taxes_paid, new.capex, new.cash, new.total_debt, new.current_assets,
                   new.current_liabilities, new.total_equity, new.intangible_assets)
                  is distinct from
                  (old.borrower_id, old.period_end, old.period_months, old.is_projection, old.source,
                   old.revenue, old.ebitda, old.ebitda_addbacks, old.interest_expense, old.scheduled_principal,
                   old.lease_payments, old.taxes_paid, old.capex, old.cash, old.total_debt, old.current_assets,
                   old.current_liabilities, old.total_equity, old.intangible_assets);
  end if;

  if not v_material then
    -- Nothing that the review or the flags are about changed: keep them.
    new.reviewed_by := old.reviewed_by;
    new.reviewed_at := old.reviewed_at;
    new.review_note := old.review_note;
    new.issues := old.issues;
    new.source_detail := old.source_detail;
    return new;
  end if;

  if new.source = 'sample' and not exists (select 1 from cov.cov_borrowers b where b.id = new.borrower_id and b.is_sample) then
    raise exception 'Sample figures can only be stored under a sample borrower.' using errcode = '42501';
  end if;

  -- A review is recorded only through cov_financials_review(), as the caller.
  -- The sample loader marks its own sample figures as reviewed by the caller.
  if tg_op = 'INSERT' and new.source = 'sample' and new.reviewed_by is not null then
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  else
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.review_note := null;
  end if;

  if new.source <> 'cfo_suite' then
    return new;
  end if;

  -- "CFO Suite" figures must be one of the CFO Suite periods of the caller's
  -- workspace, converted to US dollars at the current books rate the way the
  -- app does (src/lib/covenants/cfo-currency.ts), with CFO Suite's warnings.
  select * into v from cov.cov_cfo_periods() p
   where p.period_end = new.period_end and p.months_in_period = new.period_months
   limit 1;
  if not found then
    raise exception 'Figures marked as coming from CFO Suite must match a CFO Suite period of this workspace. Import them from CFO Suite, or enter them as your own figures.' using errcode = '42501';
  end if;
  v_cur := cov.cov_cfo_books_currency();
  v_usd := coalesce(v_cur ->> 'currency', 'USD') = 'USD';
  v_rate := case when v_usd then 1 else (v_cur ->> 'rate')::numeric end;
  if v_rate is null or v_rate <= 0 then
    raise exception 'CFO Suite''s books currency rate isn''t available, so CFO Suite figures can''t be stored.' using errcode = '22023';
  end if;
  select coalesce(array_agg(t.k), '{}') into v_bad
    from (values
      ('revenue', new.revenue, v.revenue),
      ('ebitda', new.ebitda, v.ebitda),
      ('interest_expense', new.interest_expense, abs(v.interest_expense)),
      ('taxes_paid', new.taxes_paid, v.tax),
      ('capex', new.capex, case when v.has_cash_flow is false then null else abs(v.capex) end),
      ('scheduled_principal', new.scheduled_principal, case when v.has_cash_flow is false then null else abs(v.principal_repaid) end),
      ('cash', new.cash, v.cash),
      ('total_debt', new.total_debt, v.total_debt),
      ('current_assets', new.current_assets, v.total_current_assets),
      ('current_liabilities', new.current_liabilities, v.total_current_liabilities),
      ('total_equity', new.total_equity, v.total_equity),
      ('ebitda_addbacks', new.ebitda_addbacks, null),
      ('lease_payments', new.lease_payments, null),
      ('intangible_assets', new.intangible_assets, null)
    ) t(k, stored, books)
   where not (
     (t.stored is null and t.books is null)
     or (t.stored is not null and t.books is not null
         and abs(t.stored - case when v_usd then t.books else round(t.books / v_rate, 2) end) <= 0.011));
  if new.is_projection then
    v_bad := v_bad || 'is_projection'::text;
  end if;
  if cardinality(v_bad) > 0 then
    raise exception 'These figures don''t match CFO Suite''s period ending % (%). Enter them as your own figures instead.', new.period_end, array_to_string(v_bad, ', ') using errcode = '42501';
  end if;
  if v.has_cash_flow is false and not (new.issues @> '[{"code": "cfo_no_cash_flow"}]') then v_missing := v_missing || 'cfo_no_cash_flow'::text; end if;
  if v.period_basis_confirmed is false and not (new.issues @> '[{"code": "cfo_ytd_unconfirmed"}]') then v_missing := v_missing || 'cfo_ytd_unconfirmed'::text; end if;
  if v.balance_sheet_difference is not null and abs(v.balance_sheet_difference) >= 1 and not (new.issues @> '[{"code": "cfo_balance_sheet_difference"}]') then v_missing := v_missing || 'cfo_balance_sheet_difference'::text; end if;
  if not v_usd and not (new.issues @> '[{"code": "cfo_currency_converted"}]') then v_missing := v_missing || 'cfo_currency_converted'::text; end if;
  if cardinality(v_missing) > 0 then
    raise exception 'CFO Suite''s warnings for the period ending % are missing (%). Import the period from CFO Suite again.', new.period_end, array_to_string(v_missing, ', ') using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists cov_financials_guard on cov.cov_financials;
create trigger cov_financials_guard before insert or update on cov.cov_financials
  for each row execute function cov_private.guard_financials();

-- Marks a period's figures as reviewed by the caller, with a note.
create or replace function cov.cov_financials_review(p_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid := cov.cov_current_client();
  v_note text := left(btrim(coalesce(p_note, '')), 1000);
begin
  if v_client is null or cov.cov_current_role() is null then
    raise exception 'No active workspace.' using errcode = '42501';
  end if;
  if length(v_note) < 3 then
    raise exception 'Add a short note on what you checked, so the review can be traced.' using errcode = '22023';
  end if;
  update cov.cov_financials
     set reviewed_by = auth.uid(), reviewed_at = now(), review_note = v_note
   where id = p_id and client_id = v_client;
  if not found then
    raise exception 'That period wasn''t found.' using errcode = '22023';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- COV-04 (and COV-15): sample flag fixed at creation; protected deletes
-- ---------------------------------------------------------------------------

create or replace function cov_private.guard_sample_flag()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and new.is_sample is distinct from old.is_sample then
    raise exception 'Whether a record is sample data is set when it is created and can''t be changed.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists cov_borrowers_sample_flag on cov.cov_borrowers;
create trigger cov_borrowers_sample_flag before update on cov.cov_borrowers
  for each row execute function cov_private.guard_sample_flag();
drop trigger if exists cov_facilities_sample_flag on cov.cov_facilities;
create trigger cov_facilities_sample_flag before update on cov.cov_facilities
  for each row execute function cov_private.guard_sample_flag();

-- Applies to every delete a signed-in user starts, including one that
-- cascades from deleting the borrower (a cascade runs as the table owner, so
-- the check is on auth.uid(), not current_user). Maintenance without a user
-- session (service role, database owner) is not affected.
create or replace function cov_private.guard_facility_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null or old.is_sample then
    return old;
  end if;
  if coalesce(cov.cov_current_role(), '') not in ('owner', 'admin') then
    raise exception 'Only the workspace owner or an admin can delete a facility.' using errcode = '42501';
  end if;
  if exists (select 1 from cov.cov_certificates c
              where c.facility_id = old.id and c.kind = 'compliance'
                and (c.approved_at is not null or c.submitted_at is not null)) then
    raise exception 'This facility has approved or sent compliance certificates, which are part of the record, so it can''t be deleted. Mark its covenants inactive instead.' using errcode = '23503';
  end if;
  return old;
end;
$$;

drop trigger if exists cov_facilities_delete_guard on cov.cov_facilities;
create trigger cov_facilities_delete_guard before delete on cov.cov_facilities
  for each row execute function cov_private.guard_facility_delete();

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function cov_private.guard_financials() from public, anon, authenticated;
revoke all on function cov_private.guard_sample_flag() from public, anon, authenticated;
revoke all on function cov_private.guard_facility_delete() from public, anon, authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'cov_certificate_prepare(uuid, date, text, jsonb, text)', 'cov_certificate_delete_draft(uuid)',
    'cov_certificate_transition(uuid, text, text, text, jsonb)', 'cov_financials_review(uuid, text)',
    'cov_lender_overview()', 'cov_lender_certificate(uuid)', 'cov_lender_decide(uuid, text, text)',
    'cov_certificate_message(uuid, text)']
  loop
    execute format('revoke all on function cov.%s from public, anon', f);
    execute format('grant execute on function cov.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';

commit;
