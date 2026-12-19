-- Rollback for cov_0004 (only if the cov schema move must be undone).
-- Moves every Covenant table, sequence and function back to public and
-- rewrites the function bodies back. Also remove `cov` from the API's
-- exposed schemas and redeploy the app version before cov_0004.

begin;

drop view if exists public.cov_certificates;

do $$
declare r record;
begin
  for r in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
           where s.nspname = 'cov' and c.relkind in ('r', 'p') loop
    execute format('alter table cov.%I set schema public', r.relname);
  end loop;
  for r in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
           where s.nspname = 'cov' and c.relkind = 'S' loop
    execute format('alter sequence cov.%I set schema public', r.relname);
  end loop;
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace s on s.oid = p.pronamespace
           where s.nspname = 'cov' loop
    execute format('alter function %s set schema public', r.sig);
  end loop;
  for r in select p.oid from pg_proc p join pg_namespace s on s.oid = p.pronamespace
           where s.nspname in ('public', 'cov_private') and p.prosrc like '%cov.cov\_%' loop
    execute replace(pg_get_functiondef(r.oid), 'cov.cov_', 'public.cov_');
  end loop;
end
$$;

drop schema cov;
notify pgrst, 'reload schema';

commit;
