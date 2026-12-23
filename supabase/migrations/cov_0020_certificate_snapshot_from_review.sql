-- cov_0020: the certificate a lender receives is always the app's own build (COV-R3-01).
-- WRITTEN ONLY. Apply after cov_0019, in the same window as the app deploy, on Nadeem's yes.
-- Before: review and approval compared only results, periods, facility and test date, so a
-- member could prepare a certificate through the API with a false signatory, company name,
-- an empty disclaimer or zero open issues, and it went to the lender once approved.
-- After: the transition stores the fresh server-built snapshot it was given at review and at
-- approval (only after the results check passes). Approval needs the owner or an admin, whose
-- call comes from the app with the app's own build. Rollback: cov_0020_down.sql.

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
         note = coalesce(nullif(btrim(p_note), ''), note),
         -- COV-R3-01: at review and approval the certificate becomes the server's own
         -- fresh build (signatory, company, disclaimer, open issues, statement and all),
         -- so nothing a member typed into the stored snapshot reaches the lender.
         snapshot = case when p_to in ('reviewed', 'approved') then p_snapshot else snapshot end
   where id = p_id;
  return p_to;
end;
$$;

