-- cov_0025: changes of testing frequency per covenant (COV-40, third audit round,
-- 23 Dec 2026). WRITTEN ONLY. Apply after cov_0024, with the app deploy (the app writes
-- the column when a covenant is saved). Rollback: supabase/rollback/cov_0025_down.sql.
-- [{from, frequency}]: from each date (the first test under the new frequency) the
-- covenant is tested at the new frequency; earlier test dates stay as they were.
begin;
alter table cov.cov_covenants add column if not exists frequency_changes jsonb not null default '[]'::jsonb;
alter table cov.cov_covenants drop constraint if exists cov_covenants_frequency_changes_check;
alter table cov.cov_covenants add constraint cov_covenants_frequency_changes_check
  check (jsonb_typeof(frequency_changes) = 'array' and jsonb_array_length(frequency_changes) <= 6);
comment on column cov.cov_covenants.frequency_changes is
  'Changes of testing frequency: [{from, frequency}], from = first test date under the new frequency (COV-40).';
notify pgrst, 'reload schema';
commit;
