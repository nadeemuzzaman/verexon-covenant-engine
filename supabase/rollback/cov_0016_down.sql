-- Restores cov_lender_certificate() as it was before cov_0016 (full change detail in the trail).
CREATE OR REPLACE FUNCTION cov.cov_lender_certificate(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'trail', (select coalesce(jsonb_agg(jsonb_build_object('action', l.action, 'by', l.actor_email, 'at', l.created_at, 'detail', l.detail) order by l.created_at), '[]'::jsonb)
                from cov.cov_activity l
               where l.entity_id = v_cert.id and l.entity = 'cov_certificates' and l.client_id = v_cert.client_id
                 and (l.action = 'insert' or (l.action = 'update' and l.detail ?| array['status', 'lender_status'])))
  );
end;
$function$

;
