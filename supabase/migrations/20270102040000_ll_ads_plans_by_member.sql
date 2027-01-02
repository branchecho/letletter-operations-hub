create table public.ll_ads_plans (
 user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 plan jsonb not null check(jsonb_typeof(plan->'custom')='array' and jsonb_typeof(plan->'rules')='object' and plan ?& array['custom','rules'] and octet_length(plan::text)<2000000),
 version uuid not null default gen_random_uuid()
);
alter table public.ll_ads_plans enable row level security;
revoke all on public.ll_ads_plans from public, anon, authenticated;
grant select,insert(plan),update(plan,version) on public.ll_ads_plans to authenticated;
create policy owner_enabled on public.ll_ads_plans for all to authenticated using (user_id=(select auth.uid()) and exists(select 1 from public.ll_access a where a.user_id=(select auth.uid()) and a.enabled)) with check(user_id=(select auth.uid()) and exists(select 1 from public.ll_access a where a.user_id=(select auth.uid()) and a.enabled));
insert into public.ll_ads_plans(user_id,plan) select user_id,'{"custom":[],"rules":{"shopify_ZZ_15492970742067_68015717548339":"Priority","shopify_ZZ_15479330341171_67967908708659":"Priority","shopify_ZZ_15469035159859_67932061106483":"Priority","shopify_ZZ_15466682384691_67916756255027":"Priority"}}'::jsonb from public.ll_access where enabled and (select count(*) from public.ll_access where enabled)=1;