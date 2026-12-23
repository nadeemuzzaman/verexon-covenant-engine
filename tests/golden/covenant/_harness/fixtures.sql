-- Shared fixtures for the Covenant golden SQL tests. Run as a superuser inside a transaction.
-- Company A: owner O, member M (preparer), member R (reviewer). Lender L has its own company B
-- and active lender access to facility F. One approved (not yet submitted) certificate on F.
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.test',  now()),
  ('00000000-0000-0000-0000-0000000000a2', 'member@a.test', now()),
  ('00000000-0000-0000-0000-0000000000a3', 'review@a.test', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'lender@bank.test', now());
insert into public.cfo_clients (id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Borrower Co'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'Bank');
insert into public.cfo_profiles (user_id, email, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.test', 'active'),
  ('00000000-0000-0000-0000-0000000000a2', 'member@a.test', 'active'),
  ('00000000-0000-0000-0000-0000000000a3', 'review@a.test', 'active'),
  ('00000000-0000-0000-0000-0000000000b1', 'lender@bank.test', 'active');
insert into public.cfo_memberships (user_id, client_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'owner'),
  ('00000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 'member'),
  ('00000000-0000-0000-0000-0000000000a3', 'aaaaaaaa-0000-0000-0000-000000000001', 'member'),
  ('00000000-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', 'owner');
insert into cov.cov_borrowers (id, client_id, name, is_sample) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Real Borrower LLC', false);
insert into cov.cov_facilities (id, client_id, borrower_id, name, lender, outstanding, is_sample) values
  ('f0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Senior Term Loan', 'Bank', 45000000, false);
insert into cov.cov_lender_access (client_id, facility_id, lender_email, lender_user_id, status, invited_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001', 'lender@bank.test', '00000000-0000-0000-0000-0000000000b1', 'active', '00000000-0000-0000-0000-0000000000a1');
insert into cov.cov_certificates (id, client_id, facility_id, test_date, status, snapshot, inputs_hash, prepared_by, reviewed_by, reviewed_at, approved_by, approved_at)
values ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001', '2026-06-30', 'approved',
        '{"results":[{"label":"Net leverage","status":"breach"}]}', repeat('a', 64),
        '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3', now(), '00000000-0000-0000-0000-0000000000a1', now());
