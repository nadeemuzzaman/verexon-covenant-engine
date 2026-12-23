-- Reverses cov_0010 (drops the certificate due term and its values).
alter table cov.cov_facilities drop column if exists cert_due_days;
