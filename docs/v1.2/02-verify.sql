-- Run as postgres in the SQL editor after install, again after sync.
-- Read-only aggregate checks. No secrets or individual product records.
begin read only;
with protected as (
 select oid,relname,relrowsecurity,relforcerowsecurity
 from pg_class where relnamespace='public'::regnamespace and relname in
 ('ll_products','ll_product_variants','ll_product_images','ll_product_metafields',
  'll_fields','ll_optimization_rules','ll_optimization_tasks','ll_optimization_history','ll_sync_logs','ll_product_health')
)
select count(*)=10 and bool_and(relrowsecurity and relforcerowsecurity) as forced_rls,
 bool_and(not has_any_column_privilege('anon',oid,'select,update,insert') and not has_table_privilege('anon',oid,'delete,truncate')) as anon_blocked,
 not has_column_privilege('authenticated','public.ll_fields','entries','select') as raw_fields_private,
 not has_table_privilege('authenticated','public.ll_products','update,insert,delete') as catalog_readonly,
 pg_has_role('ll_collector','ll_sync','MEMBER') and not pg_has_role('ll_collector','ll_sync','USAGE') as role_separated,
 not exists(select 1 from pg_class c cross join pg_roles r where c.relnamespace='public'::regnamespace
   and (left(c.relname,3)='wp_' or c.relname='ll_access') and c.relkind in ('r','v','p')
   and r.rolname in ('ll_collector','ll_sync') and
    (has_any_column_privilege(r.oid,c.oid,'select,insert,update') or has_table_privilege(r.oid,c.oid,'delete,truncate'))) as planner_isolated,
 (select count(*) from public.ll_products where removed_at is null) as products,
 (select count(*) from public.ll_product_variants where removed_at is null) as variants,
 (select count(*) from public.ll_product_images where removed_at is null) as images,
 (select count(*) from public.ll_fields where namespace='custom' and active and unresolved=0
  and key in ('backing_type','letter_size','letter_height','letter_type','letter_style')) as fields_resolved,
 (select count(*) from public.ll_catalog where score is null) as incomplete_checks,
 (select status from public.ll_sync_logs order by started_at desc limit 1) as last_run
from protected;
rollback;

