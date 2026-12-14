-- 只读检查，不输出 UID 或业务记录。管理员查询不能替代客户端 RLS 测试。
select c.relrowsecurity as rls, c.relforcerowsecurity as forced,
 (select count(*) from public.ll_access where enabled) as enabled_count,
 (select count(*) from pg_policies where schemaname='public' and tablename='ll_access') as policy_count,
 (select qual from pg_policies where schemaname='public' and tablename='ll_access'
  and policyname='ll_read_own_active' and cmd='SELECT' and roles=array['authenticated']::name[]) as select_rule,
 r.rolname,
 has_column_privilege(r.oid,c.oid,'user_id','SELECT') as read_uid,
 has_column_privilege(r.oid,c.oid,'enabled','SELECT') as read_enabled,
 has_column_privilege(r.oid,c.oid,'granted_at','SELECT') as read_time,
 has_any_column_privilege(r.oid,c.oid,'INSERT') as can_insert,
 has_any_column_privilege(r.oid,c.oid,'UPDATE') as can_update,
 has_table_privilege(r.oid,c.oid,'DELETE') as can_delete,
 has_table_privilege(r.oid,c.oid,'TRUNCATE') as can_truncate
from pg_class c cross join pg_roles r
where c.oid='public.ll_access'::regclass and r.rolname in ('anon','authenticated');
