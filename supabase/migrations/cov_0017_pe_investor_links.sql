-- cov_0017: the company side of PE Command Center links in Covenant Engine
-- (interop.md, "PE Command Center reads"; 23 Dec 2026).
-- WRITTEN, NOT APPLIED. Apply after PE Command Center's pe_0010_product_links,
-- coordinated with the platform merge thread.
--
-- A fund creates a one-time code in PE Command Center (only its SHA-256 is
-- stored in public.pe_links). The company's owner or admin enters it in
-- Covenant Engine to let that fund read the workspace's approved compliance
-- certificates, read-only. Covenant Engine holds no service-role key, so these
-- definer functions run as the signed-in user's session and check, themselves,
-- that the caller is an owner or admin of the active workspace
-- (cov_current_client / cov_current_role). They touch only links for
-- product = 'covenant'; CFO Suite links are left to CFO Suite.
--
-- PE owns public.pe_links and public.pe_link_approve(); these functions call
-- pe_link_approve() unchanged and never write any other PE column except
-- status and revoked_at on withdrawal. Each accept and withdrawal is written to
-- cov_activity. A new rate-limit bucket (pe_code_user) caps code checks.
--
-- Additive. Down: supabase/rollback/cov_0017_down.sql.

-- One more rate-limit bucket: code checks per user.
create or replace function cov_private.rate_bucket_ok(p_bucket text, p_key text, p_limit integer, p_window integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_bucket in ('sign_in_ip', 'sign_in_account', 'sign_up_ip', 'email_ip', 'email_account', 'import_user', 'share_create_user', 'share_view_ip', 'pe_code_user')
     and p_key ~ '^[0-9a-f]{64}$'
     and p_limit between 1 and 1000
     and p_window between 60 and 86400
$$;
revoke execute on function cov_private.rate_bucket_ok(text, text, integer, integer) from public, anon, authenticated;

create or replace function cov_private.require_manager()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_client uuid := cov.cov_current_client();
begin
  if auth.uid() is null or v_client is null or cov.cov_current_role() not in ('owner', 'admin') then
    raise exception 'Only an owner or admin of this company can manage investor access.' using errcode = '42501';
  end if;
  return v_client;
end;
$$;
revoke all on function cov_private.require_manager() from public, anon, authenticated;

create or replace function cov_private.log_pe(p_action text, p_link uuid, p_company text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into cov.cov_activity (client_id, actor, actor_email, action, entity, entity_id, summary)
  values (cov.cov_current_client(), auth.uid(), (select p.email from public.cfo_profiles p where p.user_id = auth.uid()), p_action, 'pe_links', p_link, p_company);
end;
$$;
revoke all on function cov_private.log_pe(text, uuid, text) from public, anon, authenticated;

-- What a code is for, before the company accepts it. Nothing comes back for an
-- unknown, used, withdrawn or expired code, so those can't be told apart.
-- product is returned so the app can say "this code is for CFO Suite".
create or replace function cov.cov_pe_link_preview(p_code_hash text)
returns table (link_id uuid, product text, investor_name text, company_name text, code_expires_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform cov_private.require_manager();
  if p_code_hash !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  return query
    select l.id, l.product, w.name, c.name, l.code_expires_at
      from public.pe_links l
      join public.pe_companies c on c.id = l.company_id
      left join platform.workspaces w on w.id = l.firm_id
     where l.code_hash = p_code_hash and l.status = 'requested' and l.code_expires_at > now();
end;
$$;

-- Accepts a Covenant Engine code for the active workspace. The activity log
-- names the investor (the fund's platform workspace).
create or replace function cov.cov_pe_link_accept(p_code_hash text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_client uuid := cov_private.require_manager();
  v_product text;
  v_company text;
  v_id uuid;
begin
  select l.product, coalesce(w.name, c.name) into v_product, v_company
    from public.pe_links l join public.pe_companies c on c.id = l.company_id
    left join platform.workspaces w on w.id = l.firm_id
   where l.code_hash = p_code_hash and l.status = 'requested' and l.code_expires_at > now();
  if v_product is null then
    raise exception 'code not valid' using errcode = '22023';
  end if;
  if v_product <> 'covenant' then
    raise exception 'code is for another product' using errcode = '22023';
  end if;
  v_id := public.pe_link_approve(p_code_hash, auth.uid(), v_client);
  perform cov_private.log_pe('insert', v_id, v_company);
  return v_id;
end;
$$;

-- The investors the active workspace shares certificates with. Any member may see this.
create or replace function cov.cov_pe_links()
returns table (link_id uuid, investor_name text, company_name text, approved_at timestamptz, approved_by_email text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_client uuid := cov.cov_current_client();
begin
  if auth.uid() is null or v_client is null then
    return;
  end if;
  return query
    select l.id, w.name, c.name, l.approved_at, p.email
      from public.pe_links l
      join public.pe_companies c on c.id = l.company_id
      left join platform.workspaces w on w.id = l.firm_id
      left join public.cfo_profiles p on p.user_id = l.approved_by
     where l.target_client_id = v_client and l.product = 'covenant' and l.status = 'approved'
     order by l.approved_at desc;
end;
$$;

-- Withdraws one of the active workspace's Covenant Engine links.
create or replace function cov.cov_pe_link_revoke(p_link uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_client uuid := cov_private.require_manager();
  v_id uuid;
  v_company text;
begin
  update public.pe_links l
     set status = 'revoked', revoked_at = now()
   where l.id = p_link and l.target_client_id = v_client and l.product = 'covenant' and l.status = 'approved'
  returning l.id into v_id;
  if v_id is null then
    raise exception 'link not found' using errcode = 'P0002';
  end if;
  select coalesce(w.name, c.name) into v_company
    from public.pe_links l join public.pe_companies c on c.id = l.company_id
    left join platform.workspaces w on w.id = l.firm_id
   where l.id = v_id;
  perform cov_private.log_pe('delete', v_id, v_company);
  return v_id;
end;
$$;

revoke all on function cov.cov_pe_link_preview(text) from public, anon;
revoke all on function cov.cov_pe_link_accept(text) from public, anon;
revoke all on function cov.cov_pe_links() from public, anon;
revoke all on function cov.cov_pe_link_revoke(uuid) from public, anon;
grant execute on function cov.cov_pe_link_preview(text) to authenticated;
grant execute on function cov.cov_pe_link_accept(text) to authenticated;
grant execute on function cov.cov_pe_links() to authenticated;
grant execute on function cov.cov_pe_link_revoke(uuid) to authenticated;
