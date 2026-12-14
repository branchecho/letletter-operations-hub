-- Supabase SQL Editor: read-only, no user data returned. Run the entire script.
begin read only;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000000","role":"authenticated","is_anonymous":false}';
select current_user as tested_role,
 auth.uid() = '00000000-0000-4000-8000-000000000000'::uuid as test_identity,
 not exists (select user_id from public.ll_access) as unauthorized_blocked,
 c.relrowsecurity and c.relforcerowsecurity as forced_rls,
 (select count(*) from pg_policies where schemaname='public' and tablename='ll_access')=1
 and exists (select 1 from pg_policies where schemaname='public' and tablename='ll_access'
 and policyname='ll_read_own_active' and cmd='SELECT' and roles=array['authenticated']::name[]
 and qual like '%uid()%' and qual like '%is_anonymous%' and qual like '%enabled%') as policy_ok,
 not exists (select from pg_roles r where rolname in ('authenticated','anon') and (
 has_any_column_privilege(r.oid,c.oid,'INSERT,UPDATE') or has_table_privilege(r.oid,c.oid,'DELETE,TRUNCATE')
 or has_column_privilege(r.oid,c.oid,'granted_at','SELECT')
 or (rolname='anon' and has_any_column_privilege(r.oid,c.oid,'SELECT')))) as grants_ok,
 (select count(*)=2 from pg_class where relnamespace='public'::regnamespace
 and relname in ('wp_access','wp_workspaces') and relrowsecurity) as wp_rls_on
from pg_class c where c.oid='public.ll_access'::regclass;
rollback;
