-- Undo cov_0026: items recorded as 'definitional' become 'other' (they then count as
-- ordinary adjustments under the caps), and the category is removed.
begin;
update cov.cov_adjustments set category = 'other' where category = 'definitional';
alter table cov.cov_adjustments drop constraint if exists cov_adjustments_category_check;
alter table cov.cov_adjustments add constraint cov_adjustments_category_check check (category in (
  'restructuring', 'transaction_costs', 'one_off_items', 'non_cash_items',
  'run_rate_synergies', 'pro_forma_acquisitions', 'other'));
notify pgrst, 'reload schema';
commit;
