-- cov_0005: Covenant Engine follows the company the user last chose
-- (merge stage 1, step 4, platform-merge-stage1.md D3).
--
-- Same signature, grants and fallback as before, so every RLS policy keeps
-- working. Among the user's active memberships it now prefers the company
-- stored in platform.user_state (set by the suite switcher in any Verexon
-- app); with no choice, or a choice the user is no longer a member of, it
-- returns the oldest membership exactly as before.
-- Rollback: supabase/rollback/cov_0005_down.sql

create or replace function cov.cov_current_client()
returns uuid language sql stable security definer set search_path = '' as $$
  select m.client_id
    from public.cfo_memberships m
    join public.cfo_profiles p on p.user_id = m.user_id
   where m.user_id = auth.uid()
     and p.status = 'active'
   order by (m.client_id = platform.active_workspace_for(auth.uid(), 'company')) desc nulls last,
            m.created_at
   limit 1
$$;

revoke all on function cov.cov_current_client() from public, anon;
grant execute on function cov.cov_current_client() to authenticated, service_role;
