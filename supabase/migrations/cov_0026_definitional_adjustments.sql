-- cov_0026: adjustment category for items the EBITDA definition itself sets (COV-41,
-- third audit round, 23 Dec 2026). WRITTEN ONLY. Apply after cov_0025, with the app
-- deploy. Rollback: supabase/rollback/cov_0026_down.sql.
-- 'definitional': minority interests' share, joint-venture income replaced by dividends
-- received, capitalised development costs, pension items. Part of EBITDA as defined,
-- outside every add-back cap; percentage caps on EBITDA before add-backs start after them.
begin;
alter table cov.cov_adjustments drop constraint if exists cov_adjustments_category_check;
alter table cov.cov_adjustments add constraint cov_adjustments_category_check check (category in (
  'restructuring', 'transaction_costs', 'one_off_items', 'non_cash_items',
  'run_rate_synergies', 'pro_forma_acquisitions', 'definitional', 'other'));
notify pgrst, 'reload schema';
commit;
