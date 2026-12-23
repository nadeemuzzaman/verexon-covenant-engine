-- cov_0011: the active company drives Covenant's role and header too
-- (merge stage 2 follow-up, found in the two-company live test, 23 Dec 2026).
--
-- cov_0005 made cov_current_client() follow the company chosen in the suite
-- switcher, but cov_current_role() and cov_context() still took the oldest
-- membership. With two companies that meant:
--   * the role used by RLS came from company A while the data came from B
--     (an owner of A who is only a viewer of B could write to B);
--   * the header, settings and perspective showed company A over B's data.
-- Both now use cov_current_client(). A user with one company sees no change;
-- a pending user (no active client) falls back to the oldest membership as before.
-- Rollback: supabase/rollback/cov_0011_down.sql

create or replace function cov.cov_current_role()
returns text language sql stable security definer set search_path = '' as $$
  select m.role
    from public.cfo_memberships m
   where m.user_id = auth.uid()
     and m.client_id = cov.cov_current_client()
   limit 1
$$;

revoke all on function cov.cov_current_role() from public, anon;
grant execute on function cov.cov_current_role() to authenticated, service_role;

create or replace function cov.cov_context()
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_uid uuid := auth.uid();
  v_client uuid;
  v_result jsonb;
begin
  if v_uid is null then
    return null;
  end if;
  if not exists (select 1 from public.cfo_memberships m where m.user_id = v_uid)
     or not exists (select 1 from public.cfo_profiles p where p.user_id = v_uid) then
    perform cov_private.ensure_workspace(v_uid);
  end if;

  v_client := cov.cov_current_client();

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
     where mm.user_id = p.user_id
     order by (mm.client_id = v_client) desc nulls last, mm.created_at
     limit 1
  ) m on true
  join public.cfo_clients c on c.id = m.client_id
  left join cov.cov_workspace_settings w on w.client_id = c.id
  left join public.cfo_settings s on s.id = 1
  left join cov.cov_app_settings a on a.id = 1
  where p.user_id = v_uid;

  return v_result;
end;
$function$;
