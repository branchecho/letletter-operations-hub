-- 在目标项目 SQL Editor 整段运行。仅返回元数据，不返回用户、密钥或业务行。
with inventory as (
 select c.oid,n.nspname as schema_name,c.relname as object_name,c.relkind,
 c.relrowsecurity as rls,c.relforcerowsecurity as forced
 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
 where c.relkind in ('r','p','v','m','f')
 and (n.nspname='public' or (n.nspname not in ('auth','storage','pg_catalog','information_schema')
 and c.relname ~* '(access|permission|member|role|workspace|^ll_|^wp_)'))
)
select schema_name,object_name,relkind,rls,forced,
 (select string_agg(a.attname||' '||format_type(a.atttypid,a.atttypmod),', ' order by a.attnum)
 from pg_attribute a where a.attrelid=i.oid and a.attnum>0 and not a.attisdropped) as columns,
 (select jsonb_agg(jsonb_build_object('policy',policyname,'roles',roles,'command',cmd,
 'mode',permissive,'uid_check',coalesce(qual,'')||coalesce(with_check,'') like '%uid()%'))
 from pg_policies where schemaname=i.schema_name and tablename=i.object_name) as policies,
 (select string_agg(r||':'||p,', ' order by r,p)
 from unnest(array['anon','authenticated']) r
 cross join unnest(array['SELECT','INSERT','UPDATE','DELETE']) p
 where has_table_privilege(r,i.oid,p)) as effective_table_grants
from inventory i
order by schema_name,object_name;
