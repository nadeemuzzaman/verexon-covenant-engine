-- cov_0007: display currency in Covenant Engine (feature log P18).
--
-- A workspace already has one display currency, public.cfo_clients.currency,
-- shared with CFO Suite (CFO Suite 0005 and 0011). Covenant Engine figures
-- are kept, tested and certified in US dollars; pages can now show them in
-- the workspace's display currency, converted at one rate (the latest daily
-- rate in public.platform_fx_rates), with the rate, its date and its source
-- shown beside the figures. Certificates stay in US dollars.
--
-- platform_fx_rates is readable only by the service role. Covenant Engine
-- holds no service-role key, so two narrow functions do the work:
--   cov.cov_display_currency()            the caller's display currency and today's rate
--   cov.cov_set_display_currency(text)    owner or admin sets it for the active company
-- Additive only: no table or column changes. Down: supabase/rollback/cov_0007_down.sql.

create or replace function cov.cov_display_currency()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with c as (
    select coalesce(cl.currency, 'USD') as cur
      from public.cfo_clients cl
     where cl.id = cov.cov_current_client()
  ),
  r as (
    select rate_date, source, rates
      from public.platform_fx_rates
     order by rate_date desc
     limit 1
  )
  select case
    when not exists (select 1 from c) then null
    else jsonb_build_object(
      'currency', (select cur from c),
      'rate', case when (select cur from c) = 'USD' then 1
                   else ((select rates from r) ->> (select cur from c))::numeric end,
      'rate_date', (select rate_date from r),
      'source', (select source from r)
    )
  end
$$;

create or replace function cov.cov_set_display_currency(p_currency text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_client uuid := cov.cov_current_client();
  v_role text;
  v_cur text := upper(trim(coalesce(p_currency, '')));
begin
  if v_client is null then
    raise exception 'Your workspace is not available.' using errcode = '42501';
  end if;
  select m.role into v_role
    from public.cfo_memberships m
   where m.user_id = auth.uid() and m.client_id = v_client;
  if v_role is null or v_role not in ('owner', 'admin') then
    raise exception 'Only the workspace owner or an admin can change the display currency.' using errcode = '42501';
  end if;
  if v_cur !~ '^[A-Z]{3}$' then
    raise exception 'Choose a currency.' using errcode = '22023';
  end if;
  if v_cur <> 'USD' and not exists (
    select 1 from (select rates from public.platform_fx_rates order by rate_date desc limit 1) r
     where (r.rates ->> v_cur) is not null and (r.rates ->> v_cur)::numeric > 0
  ) then
    raise exception 'No exchange rate is available for %, so it cannot be used yet.', v_cur using errcode = '22023';
  end if;
  update public.cfo_clients set currency = v_cur where id = v_client;
  return cov.cov_display_currency();
end
$$;

revoke all on function cov.cov_display_currency() from public, anon;
revoke all on function cov.cov_set_display_currency(text) from public, anon;
grant execute on function cov.cov_display_currency() to authenticated, service_role;
grant execute on function cov.cov_set_display_currency(text) to authenticated, service_role;
