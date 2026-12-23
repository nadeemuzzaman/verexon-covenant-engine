-- Rolls back cov_0018 (certificate integrity and sample-data controls).
-- Restores: direct INSERT/DELETE on cov_certificates for members, the 4-argument
-- cov_certificate_transition(), the lender functions as they were after cov_0016
-- (lender trail minimal), and removes the financial-input and sample-flag
-- triggers, the new functions and cov_covenants.cure_type.
-- Note: dropping cure_type loses each covenant's recorded cure type; every
-- covenant falls back to the deemed-EBITDA treatment.

begin;

drop trigger if exists cov_financials_guard on cov.cov_financials;
drop trigger if exists cov_borrowers_sample_flag on cov.cov_borrowers;
drop trigger if exists cov_facilities_sample_flag on cov.cov_facilities;
drop trigger if exists cov_facilities_delete_guard on cov.cov_facilities;
drop function if exists cov_private.guard_financials();
drop function if exists cov_private.guard_sample_flag();
drop function if exists cov_private.guard_facility_delete();
drop function if exists cov.cov_financials_review(uuid, text);
drop function if exists cov.cov_certificate_prepare(uuid, date, text, jsonb, text);
drop function if exists cov.cov_certificate_delete_draft(uuid);
drop function if exists cov.cov_certificate_transition(uuid, text, text, text, jsonb);

CREATE OR REPLACE FUNCTION cov.cov_certificate_transition(p_id uuid, p_to text, p_note text, p_inputs_hash text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$

;

CREATE OR REPLACE FUNCTION cov.cov_lender_overview()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
              where x.facility_id = f.id and x.submitted_at is not null)
         ) order by b.name, f.name), '[]'::jsonb)
    from cov.cov_lender_access a
    join cov.cov_facilities f on f.id = a.facility_id
    join cov.cov_borrowers b on b.id = f.borrower_id
    join public.cfo_clients c on c.id = a.client_id
   where a.status = 'active' and a.lender_user_id = auth.uid() and a.lender_email = cov_private.caller_email()
$function$

;

CREATE OR REPLACE FUNCTION cov.cov_lender_certificate(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cert cov.cov_certificates%rowtype;
begin
  select * into v_cert from cov.cov_certificates c where c.id = p_id and c.submitted_at is not null;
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
$function$

;

CREATE OR REPLACE FUNCTION cov.cov_lender_decide(p_id uuid, p_decision text, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cert cov.cov_certificates%rowtype;
begin
  if p_decision not in ('accepted', 'returned') then
    raise exception 'Unknown decision.' using errcode = '22023';
  end if;
  select * into v_cert from cov.cov_certificates c where c.id = p_id and c.submitted_at is not null for update;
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
$function$

;

CREATE OR REPLACE FUNCTION cov.cov_certificate_message(p_id uuid, p_body text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cert cov.cov_certificates%rowtype;
  v_side text;
begin
  if nullif(btrim(p_body), '') is null or length(p_body) > 2000 then
    raise exception 'Write a message of up to 2,000 characters.' using errcode = '22023';
  end if;
  select * into v_cert from cov.cov_certificates c where c.id = p_id;
  if not found then
    raise exception 'That certificate wasn''t found.' using errcode = '22023';
  end if;
  if v_cert.client_id = cov.cov_current_client() then
    v_side := 'borrower';
  elsif v_cert.submitted_at is not null and cov_private.lender_can_see(v_cert.facility_id) then
    v_side := 'lender';
  else
    raise exception 'That certificate isn''t shared with you.' using errcode = '42501';
  end if;
  if v_cert.submitted_at is null then
    raise exception 'Messages open once the certificate has been sent to the lender.' using errcode = '22023';
  end if;
  insert into cov.cov_certificate_messages (client_id, certificate_id, author, author_email, side, body)
  values (v_cert.client_id, v_cert.id, auth.uid(), cov_private.caller_email(), v_side, btrim(p_body));
end;
$function$

;

do $$
declare
  f text;
begin
  foreach f in array array[
    'cov_certificate_transition(uuid, text, text, text)', 'cov_lender_overview()', 'cov_lender_certificate(uuid)',
    'cov_lender_decide(uuid, text, text)', 'cov_certificate_message(uuid, text)']
  loop
    execute format('revoke all on function cov.%s from public, anon', f);
    execute format('grant execute on function cov.%s to authenticated', f);
  end loop;
end $$;

grant insert, delete on cov.cov_certificates to authenticated;

alter table cov.cov_covenants drop constraint if exists cov_covenants_cure_type_check;
alter table cov.cov_covenants drop column if exists cure_type;

notify pgrst, 'reload schema';

commit;
