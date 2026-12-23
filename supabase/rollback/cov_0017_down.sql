-- Removes cov_0017 (investor links). PE's own table and links are untouched.
drop function if exists cov.cov_pe_link_revoke(uuid);
drop function if exists cov.cov_pe_links();
drop function if exists cov.cov_pe_link_accept(text);
drop function if exists cov.cov_pe_link_preview(text);
drop function if exists cov_private.log_pe(text, uuid, text);
drop function if exists cov_private.require_manager();
create or replace function cov_private.rate_bucket_ok(p_bucket text, p_key text, p_limit integer, p_window integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_bucket in ('sign_in_ip', 'sign_in_account', 'sign_up_ip', 'email_ip', 'email_account', 'import_user', 'share_create_user', 'share_view_ip')
     and p_key ~ '^[0-9a-f]{64}$'
     and p_limit between 1 and 1000
     and p_window between 60 and 86400
$$;
revoke execute on function cov_private.rate_bucket_ok(text, text, integer, integer) from public, anon, authenticated;
