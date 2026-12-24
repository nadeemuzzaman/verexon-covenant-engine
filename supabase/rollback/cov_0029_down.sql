-- Rollback of cov_0029: removes the key-pinning triggers (id and created_by become updatable again).
begin;
set local lock_timeout = '5s';
do $$
declare t text;
begin
  foreach t in array array['cov_adjustments', 'cov_borrowers', 'cov_covenants', 'cov_cures', 'cov_definitions',
                           'cov_facilities', 'cov_financials', 'cov_obligation_deliveries', 'cov_obligations', 'cov_scenarios']
  loop
    execute format('drop trigger if exists %I on cov.%I', 'a_' || t || '_pin_keys', t);
  end loop;
end $$;
drop function if exists cov_private.pin_row_keys();
commit;
