-- cov_0006: lender watchlist and internal risk rating per borrower (feature I11).
--
-- Additive only: four nullable or defaulted columns on cov.cov_borrowers and a
-- trigger that stamps who changed the rating or watchlist and when. Existing
-- RLS policies, grants and the audit trigger cover the new columns, so every
-- change is in cov_activity. Numbered 0006 because cov_0005 is reserved for the
-- platform merge (active workspace). Undo: supabase/rollback/cov_0006_down.sql.

alter table cov.cov_borrowers
  add column if not exists risk_rating smallint check (risk_rating is null or risk_rating between 1 and 5),
  add column if not exists on_watchlist boolean not null default false,
  add column if not exists watch_reason text check (watch_reason is null or length(watch_reason) <= 500),
  add column if not exists rated_at timestamptz,
  add column if not exists rated_by uuid;

comment on column cov.cov_borrowers.risk_rating is 'Internal grade: 1 strong, 2 satisfactory, 3 watch, 4 substandard, 5 doubtful';

create or replace function cov_private.stamp_rating()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
     or new.risk_rating is distinct from old.risk_rating
     or new.on_watchlist is distinct from old.on_watchlist
     or new.watch_reason is distinct from old.watch_reason then
    if tg_op = 'INSERT' and new.risk_rating is null and not new.on_watchlist and new.watch_reason is null then
      return new;
    end if;
    new.rated_at := now();
    new.rated_by := auth.uid();
  else
    -- The stamp can only come from this trigger.
    new.rated_at := old.rated_at;
    new.rated_by := old.rated_by;
  end if;
  return new;
end;
$$;

drop trigger if exists cov_borrowers_stamp_rating on cov.cov_borrowers;
create trigger cov_borrowers_stamp_rating before insert or update on cov.cov_borrowers
  for each row execute function cov_private.stamp_rating();

notify pgrst, 'reload schema';
