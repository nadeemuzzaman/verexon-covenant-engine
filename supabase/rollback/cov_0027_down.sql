-- Undo cov_0027: no deemed remedy setting.
begin;
alter table cov.cov_covenants drop column if exists deemed_remedy;
notify pgrst, 'reload schema';
commit;
