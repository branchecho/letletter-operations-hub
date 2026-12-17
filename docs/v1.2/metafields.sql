-- Review after catalog.sql. Never grants browser access to per-product payloads.
begin;
create table public.ll_fields (
 namespace text not null, key text not null, definition jsonb not null,
 total integer not null check(total>=0), filled integer not null check(filled between 0 and total),
 examples jsonb not null, unresolved integer not null check(unresolved between 0 and filled),
 entries jsonb not null, active boolean not null default true,
 checked_at timestamptz not null default now(),
 draft jsonb not null default '{}' check(jsonb_typeof(draft)='object' and octet_length(draft::text)<1024),
 primary key(namespace,key)
);
alter table public.ll_fields enable row level security;
alter table public.ll_fields force row level security;
revoke all on public.ll_fields from public, anon, authenticated, ll_sync;
grant select,insert,update on public.ll_fields to ll_sync;
create policy sync_fields on public.ll_fields for all to ll_sync
 using (current_user='ll_sync') with check (current_user='ll_sync');
grant select(namespace,key,definition,total,filled,examples,unresolved,checked_at,draft),
 update(draft) on public.ll_fields to authenticated;
create policy read_fields on public.ll_fields for select to authenticated
 using (active and exists(select 1 from public.ll_access where user_id=(select auth.uid()) and enabled));
create policy edit_draft on public.ll_fields for update to authenticated
 using (active and exists(select 1 from public.ll_access where user_id=(select auth.uid()) and enabled))
 with check (active and exists(select 1 from public.ll_access where user_id=(select auth.uid()) and enabled));
-- Only allow versioned edits to the classification group. No direct rule-table writes.
create function public.ll_publish_rules(expected integer, rules jsonb, tolerance numeric, target integer)
returns integer language plpgsql security definer set search_path='' as $$
declare cfg jsonb; k text; r jsonb;
begin
 if not exists(select from public.ll_access where user_id=auth.uid() and enabled)
    or coalesce((auth.jwt()->>'is_anonymous')::boolean,true) then
   raise exception 'Denied';
 end if;
 perform pg_advisory_xact_lock(7312052);
 select settings into strict cfg from public.ll_optimization_rules where active and version=expected;
 if tolerance is null or tolerance not between 0 and 1 or target is null or target not between 1 and 100
    or rules is null or jsonb_typeof(rules)<>'object'
    or not (rules ?& array(select jsonb_object_keys(cfg->'fields'))) then raise exception 'Invalid settings'; end if;
 for k,r in select * from jsonb_each(rules) loop
   if not (cfg->'fields' ? k or exists(select from public.ll_fields f where f.active and f.namespace||'.'||f.key=k))
     or jsonb_typeof(r)<>'object' or not (r ?& array['enabled','required','types','weight'])
     or r-array['enabled','required','types','weight']<>'{}'::jsonb
     or jsonb_typeof(r->'enabled')<>'boolean' or jsonb_typeof(r->'required')<>'boolean'
     or jsonb_typeof(r->'weight')<>'number' or (r->>'weight')::numeric not between 0 and 100
     or jsonb_typeof(r->'types')<>'array' or not (r->'types' <@ '["Patches","Stickers","Charms"]'::jsonb)
     or ((r->>'enabled')::boolean and jsonb_array_length(r->'types')=0)
   then raise exception 'Invalid field'; end if;
 end loop;
 update public.ll_optimization_rules set active=false where active;
 insert into public.ll_optimization_rules(version,settings,weekly_target,active)
 values(expected+1,cfg||jsonb_build_object('fields',rules,'tolerance_cm',tolerance),target,true);
 return expected+1;
end $$;
revoke all on function public.ll_publish_rules(integer,jsonb,numeric,integer) from public,anon,ll_sync;
grant execute on function public.ll_publish_rules(integer,jsonb,numeric,integer) to authenticated;
commit;

