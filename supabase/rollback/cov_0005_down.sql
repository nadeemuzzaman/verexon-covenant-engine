-- Restores cov_current_client() as it was before cov_0005 (oldest membership).
create or replace function cov.cov_current_client()
returns uuid language sql stable security definer set search_path = '' as $$
  select m.client_id
    from public.cfo_memberships m
    join public.cfo_profiles p on p.user_id = m.user_id
   where m.user_id = auth.uid()
     and p.status = 'active'
   order by m.created_at
   limit 1
$$;

revoke all on function cov.cov_current_client() from public, anon;
grant execute on function cov.cov_current_client() to authenticated, service_role;
