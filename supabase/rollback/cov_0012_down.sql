-- Undo cov_0012: removes the reporting obligations tables and their history.
drop table if exists cov.cov_obligation_deliveries;
drop table if exists cov.cov_obligations;
notify pgrst, 'reload schema';
