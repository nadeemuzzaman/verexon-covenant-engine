-- cov_0023: lease basis for fixed charge cover (COV-39, third audit round, 23 Dec 2026).
-- WRITTEN ONLY. Apply after cov_0022, with the app deploy (the app writes the column
-- when a covenant is saved). Rollback: supabase/rollback/cov_0023_down.sql.
-- null (existing covenants): lease payments counted as entered, as before, with a note.
-- 'ebitdar': EBITDA is after rent (frozen GAAP); rent added back and counted once.
-- 'ifrs16': EBITDA before lease costs, lease interest inside interest; lease payments
-- hold the principal element only.
begin;
alter table cov.cov_covenants add column if not exists lease_basis text;
alter table cov.cov_covenants drop constraint if exists cov_covenants_lease_basis_check;
alter table cov.cov_covenants add constraint cov_covenants_lease_basis_check check (lease_basis is null or lease_basis in ('ebitdar', 'ifrs16'));
comment on column cov.cov_covenants.lease_basis is
  'Fixed charge cover: ebitdar (EBITDA after rent; rent added back and counted once) or ifrs16 (lease interest in interest; lease payments = principal element). Null: as entered (COV-39).';
notify pgrst, 'reload schema';
commit;
