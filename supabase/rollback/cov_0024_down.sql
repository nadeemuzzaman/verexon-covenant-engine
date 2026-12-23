-- Undo cov_0024: no deemed EBITDA for quarters before closing.
begin;
alter table cov.cov_definitions drop constraint if exists cov_definitions_deemed_ebitda_check;
alter table cov.cov_definitions drop column if exists deemed_ebitda;
notify pgrst, 'reload schema';
commit;
