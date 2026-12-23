-- Undo cov_0014. Restores the earlier grants; rate limiting stops (the app
-- lets attempts through when the functions are missing).
drop function if exists cov.cov_rate_blocked(text, text, integer, integer);
drop function if exists cov.cov_rate_hit(text, text, integer, integer);
drop function if exists cov_private.rate_bucket_ok(text, text, integer, integer);
drop table if exists cov_private.rate_buckets;
grant insert, update on cov.cov_workspace_settings to authenticated;
grant execute on function cov_private.touch_updated_at() to public;
grant execute on function cov_private.stamp_rating() to public;
notify pgrst, 'reload schema';
