-- cov_0016: the lender's certificate view returns only status changes in its trail
-- (column leak audit, 23 Dec 2026, finding 4).
--
-- cov_lender_certificate() gave the lender, in "trail", the full change detail of
-- every certificate update that touched status or lender_status: every column
-- changed in the same update, from and to. That can include the borrower's
-- internal review note, reviewer and approver ids and an earlier draft snapshot.
-- The lender screen shows only the new status, but the API returned it all.
-- Now each trail entry's detail holds only status and/or lender_status, each with
-- its "to" value. Same signature and shape, so the lender page (trailLine reads
-- detail[key].to) is unchanged. Nothing else in the function changes.
--
-- WRITTEN, NOT APPLIED on production (needs Nadeem's yes).
-- Down: supabase/rollback/cov_0016_down.sql restores the previous body.

create or replace function cov.cov_lender_certificate(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_cert cov.cov_certificates%rowtype;
begin
  select * into v_cert from cov.cov_certificates c where c.id = p_id and c.submitted_at is not null;
  if not found or not cov_private.lender_can_see(v_cert.facility_id) then
    raise exception 'That certificate wasn''t found or isn''t shared with you.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'id', v_cert.id,
    'facility_id', v_cert.facility_id,
    'test_date', v_cert.test_date,
    'status', v_cert.status,
    'snapshot', v_cert.snapshot,
    'approved_at', v_cert.approved_at,
    'submitted_at', v_cert.submitted_at,
    'lender_status', v_cert.lender_status,
    'lender_decided_at', v_cert.lender_decided_at,
    'lender_note', v_cert.lender_note,
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('side', m.side, 'author', m.author_email, 'body', m.body, 'at', m.created_at) order by m.created_at), '[]'::jsonb)
                   from cov.cov_certificate_messages m where m.certificate_id = v_cert.id),
    'trail', (select coalesce(jsonb_agg(jsonb_build_object(
                       'action', l.action,
                       'by', l.actor_email,
                       'at', l.created_at,
                       'detail', case when l.detail is null then null
                                      else jsonb_strip_nulls(jsonb_build_object(
                                             'status', case when l.detail ? 'status' then jsonb_build_object('to', l.detail -> 'status' -> 'to') end,
                                             'lender_status', case when l.detail ? 'lender_status' then jsonb_build_object('to', l.detail -> 'lender_status' -> 'to') end)) end)
                     order by l.created_at), '[]'::jsonb)
                from cov.cov_activity l
               where l.entity_id = v_cert.id and l.entity = 'cov_certificates' and l.client_id = v_cert.client_id
                 and (l.action = 'insert' or (l.action = 'update' and l.detail ?| array['status', 'lender_status'])))
  );
end;
$function$;

revoke all on function cov.cov_lender_certificate(uuid) from public, anon;
grant execute on function cov.cov_lender_certificate(uuid) to authenticated;
