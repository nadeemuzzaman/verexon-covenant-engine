# Covenant Engine golden regression cases (audit 23 Dec 2026)

Repo reviewed: verexon-covenant-engine @ 99cd76d (main). Every case below was run against that commit on 23 Dec 2026 and **fails on main**; each should pass once its finding is fixed. Some cases also carry guard assertions (marked "guards") that pass today and must keep passing after the fix.

## Layout

| Path | What |
|---|---|
| `_lib/build.ts` | Builders that turn each case's `input.json` into engine types (FinancialPeriod, Covenant, Cure, EbitdaDefinition) |
| `COV-xx/input.json` | Facility, covenant definition, periods, cures, adjustments |
| `COV-xx/expected.json` | Expected numbers and statuses, with tolerance |
| `COV-xx/COV-xx.golden.test.ts` | Vitest test against the real modules (`@/lib/covenants/engine`, `ebitda`, `forecast`, `parse`, `@/components/covenants/certificate-document`, `@/app/(auth)/actions`, `@/app/auth/callback/route`) |
| `COV-03`, `COV-04`, `COV-07` `/test.sql` | SQL tests against the real migrations (database permission findings) |
| `_harness/run-ts.sh` | Copies the TS cases into a repo checkout and runs them with the repo's vitest |
| `_harness/run-sql.sh`, `supabase_shim.sql`, `fixtures.sql` | Builds a fresh Postgres 16 database from `supabase/migrations/cov_00*.sql` on a minimal Supabase shim and runs every `test.sql` |
| `README.md` in each folder | Hand calculation and market-practice basis |

## How to drop them into the test suite

TypeScript (vitest, no config change needed: the repo includes `src/**/*.test.ts`):
1. Copy `_lib/` and every `COV-*/` folder (the `.ts` and `.json` files) to `src/lib/covenants/golden-audit/`.
2. `pnpm test src/lib/covenants/golden-audit` (or `bash _harness/run-ts.sh <repo-checkout>`, which does both steps).
3. `pnpm typecheck` passes with the cases in place (checked on a scratch copy).
4. Cases that need a new API use the audit's proposed name, stated at the top of the test and in `input.json` (`Covenant.cureType`, `Covenant.noConsecutiveCures`, `Covenant.annualiseFrom`, `CategoryRule.countsTowardOverallCap`, `Drivers.pikRatePct`, `Adjustment.basis = "test_date"`, `CertificateSnapshot.facility.outstandingAtTestDate`). If the fix names it differently, change the fixture, not the expected numbers.
5. COV-05/COV-06 are static checks of LICENSE, package.json, pnpm-lock.yaml and `.github/dependabot.yml`; they run from the repo root (`process.cwd()`).

SQL (needs PostgreSQL 16 and `psql`; no Supabase project is touched):
1. Start any local Postgres 16 (CI: a `postgres:16` service container).
2. `PSQL="psql -h <host> -p <port> -U postgres" bash _harness/run-sql.sh <repo-checkout>`
3. Each test prints `GOLDEN PASS COV-xx` or `GOLDEN FAIL COV-xx: <reasons>`; the exit code is the number of failures, so CI fails until all three are fixed.
4. The shim (`supabase_shim.sql`) creates roles anon/authenticated/service_role, `auth.uid()` from `request.jwt.claim.sub`, `auth.users`, and the shared platform tables the migrations reference (cfo_clients, cfo_profiles, cfo_memberships, cfo_settings, platform_fx_rates, platform.active_workspace_for). All 15 cov migrations apply cleanly on it.

## Status on main 99cd76d (run 23 Dec 2026)

| ID | Severity | Kind | Assertions failing / total | Result on main | What the failure shows |
|---|---|---|---|---|---|
| COV-01 | Critical | TS | 5 / 7 (2 guards pass) | FAIL | Mar/Jun/Sep 2026 show Breach 4.50x; expected compliant 3.75x with the cure carried; ICR variant same |
| COV-02 | High | TS | 2 / 4 (2 guards pass) | FAIL | Net-debt cure of 20 shows Cured 3.75x; expected Breach 4.30x. Cure of 60: 2.81x vs 3.90x |
| COV-03 | High | SQL | 4 / 4 checks | FAIL | Member-written drafts carry submitted_/lender_ fields; lender portal lists the unapproved draft; member records owner as reviewer; typed figures stored as source=cfo_suite |
| COV-04 | High | SQL | 3 / 4 checks (direct-delete guard passes) | FAIL | Member sets is_sample=true then deletes the real borrower; approved certificate and lender access destroyed by cascade |
| COV-05 | High | static | 5 / 6 (package.json guard passes) | FAIL | Root LICENSE is the starter's MIT licence (Abderrahim Ghazali); no THIRD_PARTY_NOTICES. Repo visibility checked by hand, not in code |
| COV-06 | High | static | 4 / 4 | FAIL | next and eslint-config-next 16.2.3 in package.json and lockfile; no Dependabot |
| COV-07 | Medium | SQL | 4 / 4 checks | FAIL | anon and authenticated can call cov_rate_hit with chosen key/limit/window; 8 anon calls lock out victim@borrower.test |
| COV-08 | Medium | TS | 7 / 11 (4 safe-path guards pass) | FAIL | Sign-in action and /auth/callback redirect to https://evil.example/login for `/\`, `/\t/`, `/\/`, `/\n/` |
| COV-09 | Medium | TS | 2 / 2 | FAIL | Adjusted EBITDA 115 vs 150 (case A), 125 vs 165 (case B) |
| COV-10 | Medium | TS | 3 / 3 | FAIL | Unused cure blocks genuine cure; consecutive cure accepted; cure on capex covenant silently ignored |
| COV-11 | Medium | TS | 2 / 3 (ICR guard passes) | FAIL | Stored debt 2015000.0000000002; 5.000000000000001x reported as Breach against max 5.00x |
| COV-12 | Medium | TS | 6 / 6 | FAIL | "each was met" with a waived covenant; no cure/waiver wording; no Default confirmation; current outstanding stated, not test-date |
| COV-14 | Medium | TS | 2 / 2 | FAIL | Projected debt stays 1,000 (expected 1,103.81); leverage 9.00x vs 10.04x |
| COV-27 | High (new) | TS | 5 / 6 (year-1 guard passes) | FAIL | ICR 7.69x / 4.55x / 3.23x Compliant on the first three tests after closing; expected 2.50x Breach |
| COV-28 | High (new) | TS | 2 / 3 (first-claim guard passes) | FAIL | Mar 2027 synergies 18 (10 + 8) instead of 8; same LTM claim on four quarters counted as 40 |
| COV-29 | Medium (new) | TS | 1 / 1 | FAIL | Year-end test uses the FY budget (3.17x, projected) instead of four actual quarters (3.80x) |

Totals: TS 13 files, 58 assertions, 46 fail and 12 guards pass; SQL 3 tests, 3 fail. Command output: `Test Files 13 failed (13); Tests 46 failed | 12 passed (58)`; `GOLDEN FAIL COV-03`, `GOLDEN FAIL COV-04`, `GOLDEN FAIL COV-07`.

## Notes
- The repository's own suite (168 tests) is unaffected: the cases were run in a scratch copy (/home/claude/audit-scratch/cov-run/repo); nothing was written to the product repository or any database.
- COV-13, COV-15 to COV-26 (Low/Medium not requested) have no golden case yet; COV-15 is partly covered by COV-04 (approved certificate must survive).

## In this repository (added with branch covenant-audit-fixes, 23 Dec 2026)

The folders live in `tests/golden/covenant/` with their structure unchanged. `pnpm test` runs the TypeScript cases (vitest includes `tests/**/*.test.ts`); `pnpm test:sql` runs `supabase/test/run.sh`, which also runs `_harness/run-sql.sh` against the repo's migrations.

Status after the fixes: TS 13 files, 58 assertions, all pass; SQL COV-03, COV-04, COV-07 print GOLDEN PASS.

Fixture changes (expected numbers unchanged, as point 4 above allows):
- COV-02: `cureType` "net_debt" renamed to "debt", the name the fix (cov_0018) uses.
- COV-10 case B: the 31 Dec 2025 quarter's EBITDA is 5 instead of 25. With the COV-01 carry-forward the September cure stays in the December LTM, so with 25 the December test passed (3.75x) without any cure and the consecutive-cure rule was never reached. With 5 the December test is a breach (LTM 80 + 20 carried = 100, 4.50x) and the consecutive cure must be refused, which is what the case tests.
- COV-07: test.sql rewritten under the alternative its README allows. The limiter stays callable by anon (the sign-in, sign-up and email forms run before a session exists and the app holds no service-role key), so the pass condition is: caller-chosen limit and window ignored, per-user buckets refused to anon and keyed on auth.uid() (one user can't fill another's), security events capped per bucket. The HMAC of account keys with the server secret is tested in `src/lib/rate-limit.test.ts`. Revoking EXECUTE from anon entirely needs a server-side service-role key (owner step).
