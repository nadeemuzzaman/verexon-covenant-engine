-- Reverses cov_0009 (drops the PIK columns and their values).
alter table cov.cov_facilities drop column if exists pik_compounding, drop column if exists pik_rate_pct;
