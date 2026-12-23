-- cov_0024: EBITDA fixed by the agreement for quarters before closing (COV-42, third
-- audit round, 23 Dec 2026). WRITTEN ONLY. Apply after cov_0023, with the app deploy
-- (the app writes the column when a definition is saved). Rollback:
-- supabase/rollback/cov_0024_down.sql.
-- Each entry {period_end, amount, reference} replaces that quarter's EBITDA (and its
-- adjustments) in every test whose twelve months include it; it is not an add-back.
begin;
alter table cov.cov_definitions add column if not exists deemed_ebitda jsonb not null default '[]'::jsonb;
alter table cov.cov_definitions drop constraint if exists cov_definitions_deemed_ebitda_check;
alter table cov.cov_definitions add constraint cov_definitions_deemed_ebitda_check
  check (jsonb_typeof(deemed_ebitda) = 'array' and jsonb_array_length(deemed_ebitda) <= 8);
comment on column cov.cov_definitions.deemed_ebitda is
  'Quarters before closing whose EBITDA the agreement fixes: [{period_end, amount, reference}] (COV-42).';
notify pgrst, 'reload schema';
commit;
