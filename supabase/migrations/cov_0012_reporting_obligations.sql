-- cov_0012: information undertakings (reporting obligations) per facility
-- (feature log P14, borrower side).
--
-- Facility agreements oblige the borrower to deliver more than the compliance
-- certificate: audited annual accounts within, say, 120 days of the year end,
-- monthly or quarterly management accounts within 30 or 45 days, the annual
-- budget before the year starts. cov_obligations holds each obligation; the
-- app works out each period's due date. cov_obligation_deliveries records when
-- each period's item was delivered.
--
-- Same controls as the other cov tables: workspace RLS, the audit trigger into
-- cov_activity and updated_at. Deleting an obligation is limited to the owner
-- or admin. Additive only. Down: supabase/rollback/cov_0012_down.sql.

create table if not exists cov.cov_obligations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default cov.cov_current_client() references public.cfo_clients(id) on delete cascade,
  facility_id uuid not null,
  label text not null check (length(btrim(label)) between 1 and 120),
  frequency text not null check (frequency in ('monthly', 'quarterly', 'semi_annual', 'annual')),
  first_period_end date not null,
  due_days integer not null check (due_days between 1 and 365),
  clause_reference text check (clause_reference is null or length(clause_reference) <= 120),
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, id),
  foreign key (client_id, facility_id) references cov.cov_facilities(client_id, id) on delete cascade
);
create index if not exists cov_obligations_facility_idx on cov.cov_obligations (facility_id);

create table if not exists cov.cov_obligation_deliveries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default cov.cov_current_client() references public.cfo_clients(id) on delete cascade,
  obligation_id uuid not null,
  period_end date not null,
  delivered_on date not null,
  note text check (note is null or length(note) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (obligation_id, period_end),
  foreign key (client_id, obligation_id) references cov.cov_obligations(client_id, id) on delete cascade,
  check (delivered_on >= period_end - 31)
);
create index if not exists cov_obligation_deliveries_client_idx on cov.cov_obligation_deliveries (client_id);

comment on table cov.cov_obligations is 'Information undertakings per facility: what the borrower must deliver, how often and how many days after each period end.';
comment on table cov.cov_obligation_deliveries is 'When each period''s reporting item was delivered to the lender.';

do $$
declare
  t text;
begin
  foreach t in array array['cov_obligations', 'cov_obligation_deliveries']
  loop
    execute format('alter table cov.%I enable row level security', t);
    execute format('revoke all on cov.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on cov.%I to authenticated', t);
    execute format('drop policy if exists %I on cov.%I', t || '_workspace', t);
    execute format(
      'create policy %I on cov.%I for all to authenticated using (client_id = (select cov.cov_current_client())) with check (client_id = (select cov.cov_current_client()))',
      t || '_workspace', t);
    execute format('drop trigger if exists %I on cov.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on cov.%I for each row execute function cov_private.log_change()', t || '_audit', t);
    execute format('drop trigger if exists %I on cov.%I', t || '_touch', t);
    execute format('create trigger %I before update on cov.%I for each row execute function cov_private.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

drop policy if exists cov_obligations_delete_manager on cov.cov_obligations;
create policy cov_obligations_delete_manager on cov.cov_obligations as restrictive for delete to authenticated
  using ((select cov.cov_current_role()) in ('owner', 'admin'));


notify pgrst, 'reload schema';
