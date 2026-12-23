-- cov_0021: remaining direct-write gaps after cov_0018 (COV-R3-02, audit re-check 3,
-- 23 Dec 2026). WRITTEN ONLY. Apply after cov_0020, in the same window as the app
-- deploy, on Nadeem's yes. Rollback: supabase/rollback/cov_0021_down.sql.
--
-- 1. Sample flag: a facility is sample data exactly when its borrower is, at insert and
--    when it moves borrower (a member could insert a facility flagged sample under a real
--    borrower, certify it and then delete it with its certificates, since sample deletes
--    skipped the checks).
-- 2. Sample facilities: delete refused while a compliance certificate on it was sent to
--    a lender; with an approved certificate, owner or admin only.
-- 3. "Uploaded file" figures (graded documented) need the SHA-256 of the file
--    (new column cov_financials.source_sha256, set by the import); changed figures on an
--    uploaded period need a new file. Rows stored before this migration keep their
--    grade until their figures change.
-- 4. Compliance certificates: prepare and review/approval refuse a snapshot whose
--    results are projected or not calculable, or whose periods are projections or
--    aren't actual stored periods of the facility's borrower.

begin;

alter table cov.cov_financials add column if not exists source_sha256 text;
comment on column cov.cov_financials.source_sha256 is
  'SHA-256 (hex) of the uploaded file these figures were read from; required when source = upload (COV-R3-02).';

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
    new.source_sha256 := old.source_sha256;
    return new;
  end if;

  -- COV-R3-02: "uploaded file" figures are graded as documented, so they must
  -- carry the SHA-256 of the file they were read from (the import records it),
  -- and changed figures need a new file: typed figures can't keep the grade.
  if new.source = 'upload' then
    if new.source_sha256 is null or new.source_sha256 !~ '^[0-9a-f]{64}$' then
      raise exception 'Figures marked as an uploaded file must come from the import, which records the file''s fingerprint. Upload the file, or enter the figures as your own.' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and old.source = 'upload' and new.source_sha256 = old.source_sha256 then
      raise exception 'These figures were read from an uploaded file. To change them, upload the corrected file or enter them as your own figures.' using errcode = '42501';
    end if;
  else
    new.source_sha256 := null;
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

create or replace function cov_private.guard_facility_sample()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_sample boolean;
begin
  -- COV-R3-02: a facility is sample data exactly when its borrower is. The sample
  -- loader creates sample facilities under the sample borrowers it creates; a real
  -- borrower's facility can't be flagged as sample (sample facilities clear in one
  -- click and skip the delete protections), and a facility can't move to a borrower
  -- of the other kind.
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  v_sample := coalesce((select b.is_sample from cov.cov_borrowers b where b.id = new.borrower_id), false);
  if tg_op = 'INSERT' then
    new.is_sample := v_sample;
  elsif new.borrower_id is distinct from old.borrower_id and v_sample is distinct from old.is_sample then
    raise exception 'A sample facility stays with sample borrowers, and a real facility with real borrowers.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists cov_facilities_sample_borrower on cov.cov_facilities;
create trigger cov_facilities_sample_borrower before insert or update of borrower_id on cov.cov_facilities
  for each row execute function cov_private.guard_facility_sample();

create or replace function cov_private.guard_facility_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return old;
  end if;
  if old.is_sample then
    -- COV-R3-02: sample data clears in one click, unless a certificate on it was
    -- approved (owner or admin only) or sent to a lender (part of the lender's
    -- record: never deleted).
    if exists (select 1 from cov.cov_certificates c
                where c.facility_id = old.id and c.kind = 'compliance' and c.submitted_at is not null) then
      raise exception 'Sample facility "%" has a certificate that was sent to a lender, which is part of the lender''s record, so it can''t be deleted.', old.name using errcode = '23503';
    end if;
    if exists (select 1 from cov.cov_certificates c
                where c.facility_id = old.id and c.kind = 'compliance' and c.approved_at is not null)
       and coalesce(cov.cov_current_role(), '') not in ('owner', 'admin') then
      raise exception 'Sample facility "%" has an approved certificate. Only the workspace owner or an admin can delete it.', old.name using errcode = '42501';
    end if;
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

create or replace function cov_private.compliance_snapshot_problem(p_client uuid, p_facility uuid, p_snapshot jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_borrower uuid;
  v_bad int;
begin
  select f.borrower_id into v_borrower from cov.cov_facilities f where f.id = p_facility and f.client_id = p_client;
  if jsonb_typeof(p_snapshot -> 'results') is distinct from 'array' or jsonb_array_length(p_snapshot -> 'results') = 0 then
    return 'A compliance certificate needs at least one covenant result.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_snapshot -> 'results') r
              where coalesce(r ->> 'status', '') not in ('pass', 'watch', 'breach', 'waived', 'cured')
                 or coalesce(r ->> 'projected', 'false') <> 'false') then
    return 'A compliance certificate can only state covenants calculated from actual figures. One or more results are projected or can''t be calculated yet.';
  end if;
  if jsonb_typeof(p_snapshot -> 'periods') is distinct from 'array' or jsonb_array_length(p_snapshot -> 'periods') = 0 then
    return 'A compliance certificate must list the input periods it rests on.';
  end if;
  -- Every period named is an actual (not projected) period of this borrower.
  select count(*) into v_bad
    from jsonb_array_elements(p_snapshot -> 'periods') e
   where coalesce(e ->> 'isProjection', '') <> 'false'
      or not exists (select 1 from cov.cov_financials x
                      where x.id::text = e ->> 'id' and x.client_id = p_client
                        and x.borrower_id = v_borrower and not x.is_projection);
  if v_bad > 0 then
    return 'A compliance certificate can only use actual figures of this borrower. One or more input periods are projections or aren''t stored.';
  end if;
  return null;
end;
$$;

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
  v_problem text;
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
  if p_kind = 'compliance' then
    v_problem := cov_private.compliance_snapshot_problem(v_client, p_facility, p_snapshot);
    if v_problem is not null then
      raise exception '%', v_problem using errcode = '22023';
    end if;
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
  v_problem text;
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
    -- COV-R3-02: a compliance certificate rests on actual figures only, and
    -- every covenant on it can be calculated.
    if v_cert.kind = 'compliance' then
      v_problem := cov_private.compliance_snapshot_problem(v_client, v_cert.facility_id, p_snapshot);
      if v_problem is not null then
        raise exception '%', v_problem using errcode = '22023';
      end if;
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
         note = coalesce(nullif(btrim(p_note), ''), note),
         -- COV-R3-01: at review and approval the certificate becomes the server's own
         -- fresh build (signatory, company, disclaimer, open issues, statement and all),
         -- so nothing a member typed into the stored snapshot reaches the lender.
         snapshot = case when p_to in ('reviewed', 'approved') then p_snapshot else snapshot end
   where id = p_id;
  return p_to;
end;
$$;

revoke all on function cov_private.guard_financials() from public, anon, authenticated;
revoke all on function cov_private.guard_facility_sample() from public, anon, authenticated;
revoke all on function cov_private.guard_facility_delete() from public, anon, authenticated;
revoke all on function cov_private.compliance_snapshot_problem(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function cov.cov_certificate_prepare(uuid, date, text, jsonb, text) from public, anon;
grant execute on function cov.cov_certificate_prepare(uuid, date, text, jsonb, text) to authenticated;
revoke all on function cov.cov_certificate_transition(uuid, text, text, text, jsonb) from public, anon;
grant execute on function cov.cov_certificate_transition(uuid, text, text, text, jsonb) to authenticated;

notify pgrst, 'reload schema';

commit;
