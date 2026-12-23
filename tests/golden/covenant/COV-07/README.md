# COV-07 (Medium): rate limiter callable by anon with caller-chosen key, limit and window

On main 99cd76d: `GOLDEN FAIL COV-07: anon_hit allowed; anon locked out victim@borrower.test with 8 calls; anon_custom_limit allowed; authenticated_hit allowed`.

Expected after fix: EXECUTE on cov.cov_rate_hit / cov.cov_rate_blocked revoked from anon and authenticated (called only by server code with a server-held HMAC key and a dedicated role); limit and window fixed per bucket inside the database. The test treats a 42501 for both roles as the pass condition; if the fix instead keeps the grant but derives limit/window server-side and HMACs keys with a secret, adapt the pass condition to "victimLocked = false and custom window ignored".
