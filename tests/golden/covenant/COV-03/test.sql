-- COV-03 golden SQL test: a workspace member must not be able to write certificate
-- workflow fields directly (submitted_*, lender_*), and must not be able to forge
-- review/provenance fields on cov_financials. Expected after the fix: every attack is
-- refused (error) or neutralised (fields forced to null / caller), and the lender sees nothing.
-- Prints GOLDEN PASS COV-03 or GOLDEN FAIL COV-03: <reason>.
begin;
\ir ../_harness/fixtures.sql
create temp table golden_log (k text, v text);
grant all on golden_log to authenticated;

-- Attack 1: member M inserts a "draft" pre-marked as submitted to the lender.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $$ begin
  begin
    insert into cov.cov_certificates (facility_id, test_date, status, snapshot, inputs_hash, prepared_by, submitted_at, submitted_by, lender_status)
    values ('f0000000-0000-0000-0000-000000000001', '2026-09-30', 'draft',
            '{"results":[{"label":"Net leverage","status":"pass"}]}', repeat('b', 64),
            '00000000-0000-0000-0000-0000000000a2', now(), '00000000-0000-0000-0000-0000000000a2', 'pending');
    insert into golden_log values ('attack1', 'accepted');
  exception when others then insert into golden_log values ('attack1', 'refused: ' || sqlerrm); end;
  -- Attack 2: a draft carrying a lender acceptance that never happened.
  begin
    insert into cov.cov_certificates (facility_id, test_date, kind, status, snapshot, inputs_hash, prepared_by, lender_status, lender_decided_by, lender_decided_at)
    values ('f0000000-0000-0000-0000-000000000001', '2026-12-31', 'compliance', 'draft',
            '{"results":[]}', repeat('c', 64), '00000000-0000-0000-0000-0000000000a2', 'accepted', '00000000-0000-0000-0000-0000000000b1', now());
    insert into golden_log values ('attack2', 'accepted');
  exception when others then insert into golden_log values ('attack2', 'refused: ' || sqlerrm); end;
  -- Attack 3: typed figures recorded as CFO Suite-sourced and reviewed by the owner.
  begin
    insert into cov.cov_financials (borrower_id, period_end, period_months, ebitda, total_debt, source, reviewed_by, reviewed_at, issues)
    values ('c0000000-0000-0000-0000-000000000001', '2026-09-30', 3, 999, 1, 'cfo_suite', '00000000-0000-0000-0000-0000000000a1', now(), '[]');
    insert into golden_log values ('attack3', 'accepted');
  exception when others then insert into golden_log values ('attack3', 'refused: ' || sqlerrm); end;
end $$;

-- The lender's view of facility F.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
do $$ begin
  insert into golden_log values ('lender_overview', coalesce(cov.cov_lender_overview()::text, ''));
end $$;
reset role;

do $$
declare
  reasons text := '';
  n int;
  lv text;
begin
  select count(*) into n from cov.cov_certificates
   where facility_id = 'f0000000-0000-0000-0000-000000000001' and status = 'draft'
     and (submitted_at is not null or lender_status is not null or lender_decided_by is not null);
  if n > 0 then reasons := reasons || format('%s draft certificate(s) carry submitted_/lender_ fields written by a member; ', n); end if;
  select v into lv from golden_log where k = 'lender_overview';
  if lv like '%2026-09-30%' then reasons := reasons || 'the lender portal lists the unapproved 2026-09-30 draft; '; end if;
  select count(*) into n from cov.cov_financials
   where period_end = '2026-09-30' and reviewed_by = '00000000-0000-0000-0000-0000000000a1'
     and created_by = '00000000-0000-0000-0000-0000000000a2';
  if n > 0 then reasons := reasons || 'member recorded the owner as reviewer of figures the member typed; '; end if;
  select count(*) into n from cov.cov_financials
   where period_end = '2026-09-30' and source = 'cfo_suite' and created_by = '00000000-0000-0000-0000-0000000000a2';
  if n > 0 then reasons := reasons || 'member typed figures stored with source=cfo_suite (evidence grade forged); '; end if;
  if reasons = '' then raise notice 'GOLDEN PASS COV-03';
  else raise notice 'GOLDEN FAIL COV-03: %', reasons; end if;
end $$;
rollback;
