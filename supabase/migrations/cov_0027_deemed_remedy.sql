-- cov_0027: "deemed remedied if met at the next test date" per covenant (COV-46, third
-- audit round, 23 Dec 2026). WRITTEN ONLY. Apply after cov_0026, with the app deploy
-- (the app writes the column when a covenant is saved). Rollback:
-- supabase/rollback/cov_0027_down.sql. Default false: no such provision (as before).
begin;
alter table cov.cov_covenants add column if not exists deemed_remedy boolean not null default false;
comment on column cov.cov_covenants.deemed_remedy is
  'The agreement deems a financial covenant breach remedied if the covenant is met at the next test date (COV-46).';
notify pgrst, 'reload schema';
commit;
