-- Undo cov_0022: every cure carries as before.
begin;
alter table cov.cov_covenants drop column if exists cure_carry_forward;
notify pgrst, 'reload schema';
commit;
