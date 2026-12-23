-- cov_0009: payment-in-kind (PIK) interest on facilities (feature log I11).
--
-- PIK interest is not paid in cash; it is added to the amount owed. A lender
-- needs the balance it will be owed at maturity, not today's outstanding.
-- Two optional columns on cov.cov_facilities: the PIK rate (% a year) and how
-- often it is added. Existing RLS policies, grants and the audit trigger
-- already cover new columns. Additive only.
-- Down: supabase/rollback/cov_0009_down.sql.

alter table cov.cov_facilities
  add column if not exists pik_rate_pct numeric
    check (pik_rate_pct is null or (pik_rate_pct > 0 and pik_rate_pct <= 30)),
  add column if not exists pik_compounding text not null default 'quarterly'
    check (pik_compounding in ('monthly', 'quarterly', 'semi_annual', 'annual'));

comment on column cov.cov_facilities.pik_rate_pct is 'Payment-in-kind interest, % a year, added to the amount owed instead of paid in cash. Null when the facility has none.';
comment on column cov.cov_facilities.pik_compounding is 'How often PIK interest is added to the amount owed.';
