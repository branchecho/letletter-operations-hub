-- Run after initial sync as postgres via Supabase SQL Editor. No real user or business data returned.
begin read only;
do $$
begin
 if not exists(select 1 from public.ll_catalog) or not exists(select 1 from public.ll_optimization_rules) then
  raise exception 'No authorized baseline';
 end if;
 if exists(select 1 from public.ll_access where user_id='00000000-0000-4000-8000-000000000099') then
  raise exception 'Test subject collision';
 end if;
end $$;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000099","role":"authenticated","is_anonymous":false}';
select current_user='authenticated' and auth.uid()='00000000-0000-4000-8000-000000000099'::uuid as identity_ok,
 not exists(select user_id from public.ll_access) as access_blocked,
 not exists(select from public.ll_catalog) and not exists(select from public.ll_products)
 and not exists(select from public.ll_product_variants) and not exists(select from public.ll_product_images)
 and not exists(select from public.ll_product_metafields) and not exists(select key from public.ll_fields) as catalog_blocked,
 not exists(select from public.ll_product_health) and not exists(select from public.ll_optimization_rules)
 and not exists(select from public.ll_optimization_tasks) and not exists(select from public.ll_optimization_history)
 and not exists(select from public.ll_sync_logs) as operations_blocked;
rollback;

