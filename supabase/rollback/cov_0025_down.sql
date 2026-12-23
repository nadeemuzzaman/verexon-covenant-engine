-- Undo cov_0025: one testing frequency per covenant.
begin;
alter table cov.cov_covenants drop constraint if exists cov_covenants_frequency_changes_check;
alter table cov.cov_covenants drop column if exists frequency_changes;
notify pgrst, 'reload schema';
commit;
