-- Reverses cov_0007. Workspace display currencies set meanwhile stay as set
-- (CFO Suite uses the same column); Covenant Engine pages show US dollars again
-- once the app no longer calls these functions.
drop function if exists cov.cov_set_display_currency(text);
drop function if exists cov.cov_display_currency();
