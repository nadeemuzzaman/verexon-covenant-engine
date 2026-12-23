-- Undo cov_0013: every share link stops working at once.
drop function if exists cov.cov_shared_certificate(text);
drop table if exists cov.cov_certificate_shares;
notify pgrst, 'reload schema';
