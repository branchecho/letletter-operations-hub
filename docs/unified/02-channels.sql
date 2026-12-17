-- Review only. Run once. Each role starts without LOGIN and without a password.
begin;
create table public.ll_channel_runs(
 id uuid primary key default gen_random_uuid(), source text not null,
 started timestamptz not null default now(),finished timestamptz,until_day date not null,
 records integer check(records>=0),status text not null check(status in ('running','success','failed')));
create index ll_channel_recent on public.ll_channel_runs(source,started desc);
create table public.ll_channel_data(
 id uuid primary key default gen_random_uuid(),source text not null,day date not null,
 report text not null,payload jsonb not null check(jsonb_typeof(payload)='object'));
create index ll_channel_days on public.ll_channel_data(source,report,day desc);
create table public.ll_links(
 source text not null,external_key text not null,product_id text not null references public.ll_products,
 primary key(source,external_key));
do $$
declare s text;t text;
begin
 foreach s in array array['merchant','search','analytics','pinterest'] loop
  execute format('create role %I nologin noinherit nobypassrls nosuperuser nocreatedb nocreaterole','ll_'||s);
  execute format('grant usage on schema public to %I','ll_'||s);
 end loop;
 foreach t in array array['ll_channel_runs','ll_channel_data','ll_links'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('alter table public.%I force row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy ll_member on public.%I for all to authenticated using
    (exists(select from public.ll_access where user_id=(select auth.uid()) and enabled))
    with check (exists(select from public.ll_access where user_id=(select auth.uid()) and enabled))',t);
  if t='ll_links' then
    grant insert,update,delete on public.ll_links to authenticated;
    continue;
  end if;
  foreach s in array array['merchant','search','analytics','pinterest'] loop
   execute format('grant select,insert,%s on public.%I to %I',case when t='ll_channel_runs' then 'update(status,finished,records)' else 'delete' end,t,'ll_'||s);
   execute format('create policy %I on public.%I for all to %I using(source=%L) with check(source=%L)','only_'||s,t,'ll_'||s,s,s);
  end loop;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;

