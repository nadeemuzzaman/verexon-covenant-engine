-- cov_0013: read-only share links for approved compliance certificates
-- (feature log P25).
--
-- The workspace owner or an admin can create a link to one approved
-- certificate for someone outside the workspace (a lender's credit team, an
-- auditor, a board member). The link carries a random 256-bit token made in
-- the app; only its SHA-256 hash is stored, so the database never holds a
-- usable link. Each link expires (1 to 90 days) and can be revoked. The public
-- page reads the frozen certificate only through cov_shared_certificate(),
-- which returns nothing for an unknown, expired or revoked link, or once the
-- certificate is withdrawn. No table is opened to the anon role.
--
-- Additive only. Down: supabase/rollback/cov_0013_down.sql.

create table if not exists cov.cov_certificate_shares (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default cov.cov_current_client() references public.cfo_clients(id) on delete cascade,
  certificate_id uuid not null references cov.cov_certificates(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  label text check (label is null or length(label) <= 120),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  view_count integer not null default 0,
  last_viewed_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_at > created_at and expires_at <= created_at + interval '90 days 1 minute')
);
create index if not exists cov_certificate_shares_cert_idx on cov.cov_certificate_shares (certificate_id);

comment on table cov.cov_certificate_shares is 'Read-only links to one approved certificate. Only the SHA-256 hash of each token is stored.';

alter table cov.cov_certificate_shares enable row level security;
revoke all on cov.cov_certificate_shares from anon, authenticated;
grant select, insert on cov.cov_certificate_shares to authenticated;
grant update (revoked_at) on cov.cov_certificate_shares to authenticated;

drop policy if exists cov_certificate_shares_workspace on cov.cov_certificate_shares;
create policy cov_certificate_shares_workspace on cov.cov_certificate_shares for all to authenticated
  using (client_id = (select cov.cov_current_client()))
  with check (client_id = (select cov.cov_current_client()));

-- Only the owner or an admin creates or revokes links, and only for an approved
-- compliance certificate of the active company.
drop policy if exists cov_certificate_shares_insert_manager on cov.cov_certificate_shares;
create policy cov_certificate_shares_insert_manager on cov.cov_certificate_shares as restrictive for insert to authenticated
  with check (
    (select cov.cov_current_role()) in ('owner', 'admin')
    and revoked_at is null and view_count = 0 and last_viewed_at is null
    and exists (
      select 1 from cov.cov_certificates c
       where c.id = certificate_id and c.client_id = (select cov.cov_current_client())
         and c.status = 'approved' and c.kind = 'compliance'
    )
  );
drop policy if exists cov_certificate_shares_update_manager on cov.cov_certificate_shares;
create policy cov_certificate_shares_update_manager on cov.cov_certificate_shares as restrictive for update to authenticated
  using ((select cov.cov_current_role()) in ('owner', 'admin'))
  with check (revoked_at is not null);

drop trigger if exists cov_certificate_shares_audit on cov.cov_certificate_shares;
create trigger cov_certificate_shares_audit after insert or update or delete on cov.cov_certificate_shares
  for each row execute function cov_private.log_change();
drop trigger if exists cov_certificate_shares_touch on cov.cov_certificate_shares;
create trigger cov_certificate_shares_touch before update on cov.cov_certificate_shares
  for each row execute function cov_private.touch_updated_at();

-- The public read. Takes the token's hash (computed by the app), never a row id.
create or replace function cov.cov_shared_certificate(p_hash text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_share cov.cov_certificate_shares%rowtype;
  v_cert cov.cov_certificates%rowtype;
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select * into v_share from cov.cov_certificate_shares s
   where s.token_hash = p_hash and s.revoked_at is null and s.expires_at > now();
  if not found then
    return null;
  end if;
  select * into v_cert from cov.cov_certificates c
   where c.id = v_share.certificate_id and c.status = 'approved' and c.kind = 'compliance';
  if not found then
    return null;
  end if;
  update cov.cov_certificate_shares
     set view_count = view_count + 1, last_viewed_at = now()
   where id = v_share.id;
  return jsonb_build_object(
    'id', v_cert.id,
    'test_date', v_cert.test_date,
    'snapshot', v_cert.snapshot,
    'prepared_at', v_cert.prepared_at,
    'reviewed_at', v_cert.reviewed_at,
    'approved_at', v_cert.approved_at,
    'submitted_at', v_cert.submitted_at,
    'note', v_cert.note,
    'inputs_hash', v_cert.inputs_hash,
    'company', (select c.name from public.cfo_clients c where c.id = v_cert.client_id),
    'expires_at', v_share.expires_at
  );
end;
$$;
revoke all on function cov.cov_shared_certificate(text) from public;
grant execute on function cov.cov_shared_certificate(text) to anon, authenticated;

notify pgrst, 'reload schema';
