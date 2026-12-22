-- Undo cov_0006: removes the watchlist and rating columns and their trigger.
drop trigger if exists cov_borrowers_stamp_rating on cov.cov_borrowers;
drop function if exists cov_private.stamp_rating();
alter table cov.cov_borrowers
  drop column if exists rated_by,
  drop column if exists rated_at,
  drop column if exists watch_reason,
  drop column if exists on_watchlist,
  drop column if exists risk_rating;
notify pgrst, 'reload schema';
