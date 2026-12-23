-- Undo cov_0023: fixed charge cover counts lease payments as entered.
begin;
alter table cov.cov_covenants drop constraint if exists cov_covenants_lease_basis_check;
alter table cov.cov_covenants drop column if exists lease_basis;
notify pgrst, 'reload schema';
commit;
