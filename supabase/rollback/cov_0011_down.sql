-- Restores cov_current_role() and cov_context() as they were before cov_0011 (oldest membership).
create or replace function cov.cov_current_role()
returns text language sql stable security definer set search_path = '' as $$
  select m.role
    from public.cfo_memberships m
    join public.cfo_profiles p on p.user_id = m.user_id
   where m.user_id = auth.uid()
     and p.status = 'active'
   order by m.created_at
   limit 1
$$;
revoke all on function cov.cov_current_role() from public, anon;
grant execute on function cov.cov_current_role() to authenticated, service_role;

create or replace function cov.cov_context()
returns jsonb language plpgsql security definer set search_path = '' as $function$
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
    'user_id', p.user_id, 'email', p.email, 'full_name', p.full_name, 'status', p.status,
    'is_platform_admin', p.is_platform_admin, 'client_id', c.id, 'client_name', c.name, 'role', m.role,
    'display_units', c.display_units, 'fiscal_year_end_month', c.fiscal_year_end_month,
    'perspective', coalesce(w.perspective, 'borrower'), 'watch_buffer_pct', w.watch_buffer_pct,
    'signatory_name', w.signatory_name, 'signatory_title', w.signatory_title,
    'platform', jsonb_build_object('product_name', s.product_name, 'support_email', s.support_email, 'require_approval', s.require_approval),
    'app', jsonb_build_object('default_watch_buffer_pct', a.default_watch_buffer_pct, 'require_input_review', a.require_input_review, 'certificate_disclaimer', a.certificate_disclaimer)
  )
  into v_result
  from public.cfo_profiles p
  join lateral (
    select mm.client_id, mm.role from public.cfo_memberships mm
     where mm.user_id = p.user_id order by mm.created_at limit 1
  ) m on true
  join public.cfo_clients c on c.id = m.client_id
  left join cov.cov_workspace_settings w on w.client_id = c.id
  left join public.cfo_settings s on s.id = 1
  left join cov.cov_app_settings a on a.id = 1
  where p.user_id = v_uid;

  return v_result;
end;
$function$;
