-- cov_0029: row keys can't be moved by a signed-in user (PLAT-F11-01 class check).
--
-- The platform audit's PLAT-F11-01 (War Room) let a user change a row's key to take
-- over another workspace. Checked here on every Covenant table a signed-in user can
-- update (24 Dec 2026):
--   - client_id: the row policies' WITH CHECK requires the user's current company,
--     so a row can't be moved to another company. No change needed.
--   - facility_id, borrower_id, covenant_id, definition_id, obligation_id,
--     financial_id: composite foreign keys (client_id, ...) keep them inside the
--     same company. No change needed.
--   - cfo_clients, cfo_memberships and profiles: no key column is updatable by a
--     signed-in user.
--   - id and created_by/created_at were still updatable on 10 tables. Neither moves
--     data to another company, but a changed id breaks the activity trail and a
--     changed created_by misstates who made a record. This migration refuses a
--     changed id or client_id and keeps created_by and created_at, for the
--     authenticated and anon roles only (trusted definer functions run as the
--     owner and are unaffected). An unchanged value, as an upsert sends it, passes.
-- Rollback: supabase/rollback/cov_0029_down.sql. Test: supabase/test/cov_0029_pin_keys.test.sql.
begin;
set local lock_timeout = '5s';

create or replace function cov_private.pin_row_keys()
returns trigger
language plpgsql
security invoker -- current_user must be the caller's role (a definer would always see the owner)
set search_path = ''
as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := to_jsonb(old);
  v_keep jsonb := '{}';
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if v_new->'id' is distinct from v_old->'id' or v_new->'client_id' is distinct from v_old->'client_id' then
    raise exception 'A record can''t change its id or company.' using errcode = '42501';
  end if;
  if v_old ? 'created_by' then v_keep := v_keep || jsonb_build_object('created_by', v_old->'created_by'); end if;
  if v_old ? 'created_at' then v_keep := v_keep || jsonb_build_object('created_at', v_old->'created_at'); end if;
  if v_keep <> '{}' then
    new := jsonb_populate_record(new, v_keep);
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['cov_adjustments', 'cov_borrowers', 'cov_covenants', 'cov_cures', 'cov_definitions',
                           'cov_facilities', 'cov_financials', 'cov_obligation_deliveries', 'cov_obligations', 'cov_scenarios']
  loop
    execute format('drop trigger if exists %I on cov.%I', t || '_pin_keys', t);
    -- "a_" sorts it before the other before-update triggers.
    execute format('drop trigger if exists %I on cov.%I', 'a_' || t || '_pin_keys', t);
    execute format('create trigger %I before update on cov.%I for each row execute function cov_private.pin_row_keys()', 'a_' || t || '_pin_keys', t);
  end loop;
end $$;

commit;
