-- cov_0008: CFO Suite import currency.
--
-- CFO Suite keeps each workspace's figures in its books currency
-- (public.cfo_clients.books_currency, CFO Suite 0011), as uploaded. Covenant
-- Engine keeps, tests and certifies in US dollars. Before this, an import from
-- CFO Suite copied the figures unchanged, so a workspace keeping its books in
-- PKR or AED would have had those amounts treated as dollars.
--
-- cov.cov_cfo_books_currency() tells the app the active company's books
-- currency and the latest daily rate (units per 1 USD, with date and source),
-- read from the server-only rates table. The app converts on import and
-- records the rate on every imported period. Additive only.
-- Down: supabase/rollback/cov_0008_down.sql.

create or replace function cov.cov_cfo_books_currency()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_client uuid := cov.cov_current_client();
  v_cur text;
  v_rate_date date;
  v_source text;
  v_rates jsonb;
begin
  if v_client is null then
    return null;
  end if;
  begin
    select coalesce(cl.books_currency, 'USD') into v_cur from public.cfo_clients cl where cl.id = v_client;
  exception when undefined_column then
    v_cur := 'USD';
  end;
  v_cur := coalesce(v_cur, 'USD');
  if v_cur = 'USD' then
    return jsonb_build_object('currency', 'USD', 'rate', 1, 'rate_date', null, 'source', null);
  end if;
  begin
    select r.rate_date, r.source, r.rates into v_rate_date, v_source, v_rates
      from public.platform_fx_rates r order by r.rate_date desc limit 1;
  exception when undefined_table then
    v_rates := null;
  end;
  return jsonb_build_object(
    'currency', v_cur,
    'rate', case when v_rates is null then null else (v_rates ->> v_cur)::numeric end,
    'rate_date', v_rate_date,
    'source', v_source
  );
end;
$$;

revoke all on function cov.cov_cfo_books_currency() from public, anon;
grant execute on function cov.cov_cfo_books_currency() to authenticated, service_role;
