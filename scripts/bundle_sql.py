"""Generate the one-shot V1.2 script from the same SQL used by tests."""
from pathlib import Path

directory = Path(__file__).resolve().parents[1]/"docs"/"v1.2"
header = """-- V1.2. Run once as postgres in Supabase SQL Editor after approval.
-- The last result contains a newly generated dedicated password. Keep it private.
begin;
do $preflight$
begin
 if not exists (select from pg_class where oid='public.ll_access'::regclass and relrowsecurity and relforcerowsecurity)
    or not exists(select from public.ll_access where enabled)
    or not exists(select from pg_policies where schemaname='public' and tablename='ll_access'
        and policyname='ll_read_own_active' and cmd='SELECT' and roles=array['authenticated']::name[])
    or exists(select from pg_roles where rolname in ('ll_collector','ll_sync'))
    or exists(select from pg_class where relnamespace='public'::regnamespace and left(relname,3)='ll_'
      and relkind in ('r','v','m','p') and relname<>'ll_access')
 then raise exception 'Unexpected schema, authorization or roles. Stop and inspect.'; end if;
end $preflight$;
"""
footer = """
-- No schema changes to the shared planner. Temporary handoff is visible to this SQL session only.
create temporary table ll_handoff(secret text) on commit preserve rows;
revoke all on pg_temp.ll_handoff from public,anon,authenticated,ll_sync;
do $provision$
declare secret text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 t text;
begin
 execute format('create role ll_collector login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 2 password %L',secret);
 grant ll_sync to ll_collector;
 foreach t in array array['ll_products','ll_product_variants','ll_product_images','ll_product_metafields','ll_product_health',
  'll_fields','ll_optimization_rules','ll_optimization_tasks','ll_optimization_history','ll_sync_logs'] loop
   if not exists(select from pg_class where oid=('public.'||t)::regclass and relrowsecurity and relforcerowsecurity)
      or has_any_column_privilege('anon','public.'||t,'select,insert,update')
      or has_table_privilege('anon','public.'||t,'delete,truncate')
   then raise exception 'Unsafe access'; end if;
 end loop;
 if exists(select from pg_class c cross join pg_roles r where c.relnamespace='public'::regnamespace
   and (left(c.relname,3)='wp_' or c.relname='ll_access') and c.relkind in ('r','v','p')
   and r.rolname in ('ll_collector','ll_sync') and
    (has_any_column_privilege(r.oid,c.oid,'select,insert,update') or has_table_privilege(r.oid,c.oid,'delete,truncate')))
 then raise exception 'Unexpected inherited grants'; end if;
 insert into pg_temp.ll_handoff values(secret);
end $provision$;
notify pgrst, 'reload schema';
commit;
delete from pg_temp.ll_handoff returning secret as collector_password_private;
"""
parts = [header]
for name in ("migration.DRAFT","catalog","metafields"):
    sql=(directory/(name+".sql")).read_text(encoding="utf8")
    body=sql.split("\nbegin;\n",1)[1].rsplit("\ncommit;",1)[0]
    parts.append(body)
parts.append(footer)
(directory/"01-v12-install.sql").write_text("\n".join(parts),encoding="utf8")

