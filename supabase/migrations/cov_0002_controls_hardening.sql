-- cov_0002: control hardening found in the v1.0 audit.
--
-- 1. Deleting a borrower or facility (and everything under it) is limited to
--    the workspace owner or admin in the database itself, not only in the app.
--    Sample rows stay removable by anyone in the workspace.
-- 2. Certificate workflow: segregation of duties. When a workspace has more
--    than one member, the reviewer must differ from the preparer and the
--    approver must differ from the reviewer. A one-person workspace can still
--    complete the workflow; the certificate records who did each step.
-- 3. Withdrawing an approved certificate is limited to the owner or admin.
--
-- Additive and safe to re-run.

drop policy if exists cov_borrowers_delete_manager on public.cov_borrowers;
create policy cov_borrowers_delete_manager on public.cov_borrowers as restrictive for delete to authenticated
  using (is_sample or public.cov_current_role() in ('owner', 'admin'));

drop policy if exists cov_facilities_delete_manager on public.cov_facilities;
create policy cov_facilities_delete_manager on public.cov_facilities as restrictive for delete to authenticated
  using (is_sample or public.cov_current_role() in ('owner', 'admin'));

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
