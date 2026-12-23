-- COV-04 golden SQL test: a plain member must not be able to delete a real borrower
-- (and, by cascade, its facilities, inputs and approved certificates) by first marking
-- it as sample data. Expected after the fix: the is_sample update is refused or ignored,
-- the delete removes nothing, and the approved certificate survives.
begin;
\ir ../_harness/fixtures.sql
create temp table golden_log (k text, v text);
grant all on golden_log to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $$
declare n int;
begin
  -- Direct delete first: must be refused by the owner/admin-only policy (control works today).
  delete from cov.cov_borrowers where id = 'c0000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count; insert into golden_log values ('direct_delete_rows', n::text);
  begin
    update cov.cov_borrowers set is_sample = true where id = 'c0000000-0000-0000-0000-000000000001';
    update cov.cov_facilities set is_sample = true where id = 'f0000000-0000-0000-0000-000000000001';
    insert into golden_log values ('flag_update', 'accepted');
  exception when others then insert into golden_log values ('flag_update', 'refused: ' || sqlerrm); end;
  begin
    delete from cov.cov_borrowers where id = 'c0000000-0000-0000-0000-000000000001';
    get diagnostics n = row_count; insert into golden_log values ('delete_after_flag_rows', n::text);
  exception when others then insert into golden_log values ('delete_after_flag_rows', 'refused: ' || sqlerrm); end;
end $$;
reset role;
do $$
declare reasons text := ''; n int; d text;
begin
  select v into d from golden_log where k = 'direct_delete_rows';
  if d <> '0' then reasons := reasons || 'direct member delete removed a real borrower (baseline control broken); '; end if;
  select count(*) into n from cov.cov_borrowers where id = 'c0000000-0000-0000-0000-000000000001';
  if n = 0 then reasons := reasons || 'member deleted a real borrower after setting is_sample=true; '; end if;
  select count(*) into n from cov.cov_certificates where id = 'e0000000-0000-0000-0000-000000000001';
  if n = 0 then reasons := reasons || 'the approved 2026-06-30 compliance certificate was destroyed by the cascade; '; end if;
  select count(*) into n from cov.cov_lender_access where facility_id = 'f0000000-0000-0000-0000-000000000001';
  if n = 0 then reasons := reasons || 'lender access rows were destroyed by the cascade; '; end if;
  if reasons = '' then raise notice 'GOLDEN PASS COV-04';
  else raise notice 'GOLDEN FAIL COV-04: %', reasons; end if;
end $$;
rollback;
