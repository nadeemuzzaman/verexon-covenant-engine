-- cov_0022: per-covenant setting for carrying an EBITDA cure into later tests on
-- cash-flow covenants (COV-R3-06, audit re-check 3, 23 Dec 2026).
-- WRITTEN ONLY. Apply after cov_0021, with the app deploy (the app writes the
-- column when a covenant is saved). Rollback: supabase/rollback/cov_0022_down.sql.
-- Default true keeps today's behaviour (COV-01: a cure is deemed EBITDA of the cured
-- quarter and counts in every later test whose twelve months include it). False:
-- the agreement limits the cure to the Relevant Period it cured (interest cover,
-- debt service cover and fixed charge cover only; leverage always carries).
begin;
alter table cov.cov_covenants add column if not exists cure_carry_forward boolean not null default true;
comment on column cov.cov_covenants.cure_carry_forward is
  'Cash-flow covenants: false when an EBITDA cure counts only in the test it cured (COV-R3-06). Default true.';
notify pgrst, 'reload schema';
commit;
