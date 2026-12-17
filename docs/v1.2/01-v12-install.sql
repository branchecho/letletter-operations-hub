-- V1.2. Run once as postgres in Supabase SQL Editor after approval.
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

create role ll_sync nologin noinherit nosuperuser nobypassrls;
grant usage on schema public to ll_sync;
create table public.ll_products (
  id text primary key,
  title text not null,
  handle text not null,
  url text,
  description text,
  product_type text,
  vendor text,
  tags text[],
  status text not null,
  created_at timestamptz,
  published_at timestamptz,
  updated_at timestamptz not null,
  seo_title text,
  seo_description text,
  collections jsonb not null default '[]',
  synced_at timestamptz not null default now(),
  removed_at timestamptz
);
alter table public.ll_products enable row level security;
alter table public.ll_products force row level security;
revoke all on public.ll_products from public, anon, authenticated;
grant select on public.ll_products to authenticated;
create policy ll_operator on public.ll_products for select to authenticated
 using (exists (select 1 from public.ll_access a where a.user_id=(select auth.uid()) and a.enabled));
grant select,insert,update on public.ll_products to ll_sync;
create policy ll_job on public.ll_products for all to ll_sync
 using (current_user='ll_sync') with check (current_user='ll_sync');

create table public.ll_product_variants (
  id text primary key,
  product_id text not null references public.ll_products,
  title text,
  sku text,
  price numeric(18,4),
  currency text,
  inventory_quantity integer,
  inventory_policy text,
  synced_at timestamptz default now(),
  removed_at timestamptz
);
alter table public.ll_product_variants enable row level security;
alter table public.ll_product_variants force row level security;
revoke all on public.ll_product_variants from public, anon, authenticated;
grant select on public.ll_product_variants to authenticated;
create policy ll_operator on public.ll_product_variants for select to authenticated
 using (exists (select 1 from public.ll_access a where a.user_id=(select auth.uid()) and a.enabled));
grant select,insert,update on public.ll_product_variants to ll_sync;
create policy ll_job on public.ll_product_variants for all to ll_sync
 using (current_user='ll_sync') with check (current_user='ll_sync');

create table public.ll_product_images (
  product_id text references public.ll_products,
  media_id text,
  url text,
  alt text,
  position integer,
  removed_at timestamptz,
  primary key(product_id,media_id)
);
alter table public.ll_product_images enable row level security;
alter table public.ll_product_images force row level security;
revoke all on public.ll_product_images from public, anon, authenticated;
grant select on public.ll_product_images to authenticated;
create policy ll_operator on public.ll_product_images for select to authenticated
 using (exists (select 1 from public.ll_access a where a.user_id=(select auth.uid()) and a.enabled));
grant select,insert,update on public.ll_product_images to ll_sync;
create policy ll_job on public.ll_product_images for all to ll_sync
 using (current_user='ll_sync') with check (current_user='ll_sync');

create table public.ll_product_metafields (
  product_id text references public.ll_products,
  namespace text,
  key text,
  value_type text,
  value text,
  removed_at timestamptz,
  primary key(product_id,namespace,key)
);
alter table public.ll_product_metafields enable row level security;
alter table public.ll_product_metafields force row level security;
revoke all on public.ll_product_metafields from public, anon, authenticated;
grant select on public.ll_product_metafields to authenticated;
create policy ll_operator on public.ll_product_metafields for select to authenticated
 using (exists (select 1 from public.ll_access a where a.user_id=(select auth.uid()) and a.enabled));
grant select,insert,update on public.ll_product_metafields to ll_sync;
create policy ll_job on public.ll_product_metafields for all to ll_sync
 using (current_user='ll_sync') with check (current_user='ll_sync');

create table public.ll_optimization_rules (
  version integer primary key,
  settings jsonb not null,
  weekly_target integer not null default 10 check(weekly_target between 1 and 100),
  active boolean not null default false
);
alter table public.ll_optimization_rules enable row level security;
alter table public.ll_optimization_rules force row level security;
revoke all on public.ll_optimization_rules from public, anon, authenticated;
grant select on public.ll_optimization_rules to authenticated;
create policy ll_operator on public.ll_optimization_rules for select to authenticated
 using (exists (select 1 from public.ll_access a where a.user_id=(select auth.uid()) and a.enabled));
grant select on public.ll_optimization_rules to ll_sync;
create policy ll_job on public.ll_optimization_rules for all to ll_sync
 using (current_user='ll_sync') with check (current_user='ll_sync');

create table public.ll_sync_logs (
  id uuid primary key default gen_random_uuid(),
  run_key text unique not null,
  shop_domain text not null,
  kind text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null check(status in ('running','success','partial','failed')),
  total integer,
  succeeded integer,
  failed integer,
  error_code text,
  watermark timestamptz
);
alter table public.ll_sync_logs enable row level security;
alter table public.ll_sync_logs force row level security;
revoke all on public.ll_sync_logs from public, anon, authenticated;
grant select on public.ll_sync_logs to authenticated;
create policy ll_operator on public.ll_sync_logs for select to authenticated
 using (exists (select 1 from public.ll_access a where a.user_id=(select auth.uid()) and a.enabled));
grant select,insert,update on public.ll_sync_logs to ll_sync;
create policy ll_job on public.ll_sync_logs for all to ll_sync
 using (current_user='ll_sync') with check (current_user='ll_sync');

create table public.ll_product_health (
  product_id text references public.ll_products,
  run_id uuid references public.ll_sync_logs,
  version integer not null references public.ll_optimization_rules,
  score integer check(score between 0 and 100),
  issues jsonb not null,
  inventory_alerts jsonb not null,
  fingerprint text not null,
  checked_at timestamptz not null default now(),
  checks jsonb not null default '[]',
  primary key(product_id,run_id)
);
alter table public.ll_product_health enable row level security;
alter table public.ll_product_health force row level security;
revoke all on public.ll_product_health from public, anon, authenticated;
grant select on public.ll_product_health to authenticated;
create policy ll_operator on public.ll_product_health for select to authenticated
 using (exists (select 1 from public.ll_access a where a.user_id=(select auth.uid()) and a.enabled));
grant select,insert on public.ll_product_health to ll_sync;
create policy ll_job on public.ll_product_health for all to ll_sync
 using (current_user='ll_sync') with check (current_user='ll_sync');

create table public.ll_optimization_tasks (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.ll_products,
  week_start date not null,
  fingerprint text not null,
  source text not null default 'manual' check(source in ('manual','weekly')),
  resolved_codes text[],
  completed_at timestamptz,
  state text not null default 'pending' check(state in ('pending','working','done','review','removed')),
  priority smallint default 2 check(priority between 1 and 3),
  note text,
  created_at timestamptz default now(),
  unique(product_id,week_start,fingerprint)
);
alter table public.ll_optimization_tasks enable row level security;
alter table public.ll_optimization_tasks force row level security;
revoke all on public.ll_optimization_tasks from public, anon, authenticated;
grant select on public.ll_optimization_tasks to authenticated;
create policy ll_operator on public.ll_optimization_tasks for select to authenticated
 using (exists (select 1 from public.ll_access a where a.user_id=(select auth.uid()) and a.enabled));
grant select,insert,update on public.ll_optimization_tasks to ll_sync;
create policy ll_job on public.ll_optimization_tasks for all to ll_sync
 using (current_user='ll_sync') with check (current_user='ll_sync');

create table public.ll_optimization_history (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.ll_optimization_tasks,
  run_id uuid references public.ll_sync_logs,
  recorded_at timestamptz not null default now(),
  before_data jsonb not null,
  after_data jsonb,
  before_score integer check(before_score between 0 and 100),
  after_score integer check(after_score between 0 and 100),
  change_note text,
  unique(task_id,run_id)
);
alter table public.ll_optimization_history enable row level security;
alter table public.ll_optimization_history force row level security;
revoke all on public.ll_optimization_history from public, anon, authenticated;
grant select on public.ll_optimization_history to authenticated;
create policy ll_operator on public.ll_optimization_history for select to authenticated
 using (exists (select 1 from public.ll_access a where a.user_id=(select auth.uid()) and a.enabled));
grant select,insert on public.ll_optimization_history to ll_sync;
create policy ll_job on public.ll_optimization_history for all to ll_sync
 using (current_user='ll_sync') with check (current_user='ll_sync');

create unique index ll_one_active_rule on public.ll_optimization_rules(active) where active;
insert into public.ll_optimization_rules(version,settings,active) values
 (1,'{"weights":[20,20,20,15,15,10],"fields":{"productType":{"types":["Patches","Stickers","Charms"],"enabled":true,"required":true,"weight":3},"collections":{"types":["Patches","Stickers","Charms"],"enabled":true,"required":true,"weight":2},"custom.letter_height":{"types":["Patches","Stickers","Charms"],"enabled":true,"required":true,"weight":3},"custom.letter_size":{"types":["Patches","Stickers","Charms"],"enabled":true,"required":true,"weight":2},"custom.letter_type":{"types":["Patches","Stickers","Charms"],"enabled":true,"required":true,"weight":2},"custom.letter_style":{"types":["Patches","Stickers","Charms"],"enabled":true,"required":true,"weight":1},"custom.backing_type":{"types":["Patches","Stickers"],"enabled":true,"required":true,"weight":2}},"tolerance_cm":0.1,"min_age_days":90,"sku_prefix":"LL-"}',true);
create index ll_product_changes on public.ll_products(updated_at,id);
create index ll_variant_parent on public.ll_product_variants(product_id);
create index ll_variant_sku on public.ll_product_variants(sku);
create index ll_checks on public.ll_product_health(product_id,checked_at desc);
create index ll_runs on public.ll_sync_logs(started_at desc);
create index ll_week on public.ll_optimization_tasks(week_start,state);
create unique index ll_open_product on public.ll_optimization_tasks(product_id) where state in ('pending','working','review');
grant insert(product_id,week_start,fingerprint,priority,note),update(state,priority,note)
 on public.ll_optimization_tasks to authenticated;
create policy ll_task_add on public.ll_optimization_tasks for insert to authenticated
 with check (source='manual' and state='pending' and exists
 (select 1 from public.ll_access where user_id=(select auth.uid()) and enabled));
create policy ll_task_edit on public.ll_optimization_tasks for update to authenticated
 using (exists (select 1 from public.ll_access where user_id=(select auth.uid()) and enabled))
 with check (exists (select 1 from public.ll_access where user_id=(select auth.uid()) and enabled));
alter table public.ll_products add column snapshot jsonb not null default '{}';
alter table public.ll_optimization_tasks add column baseline jsonb, add column initial_score integer;
create function public.ll_baseline() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 select p.snapshot,h.score,h.fingerprint into strict new.baseline,new.initial_score,new.fingerprint
 from public.ll_products p join public.ll_product_health h on h.product_id=p.id
 where p.id=new.product_id and p.removed_at is null order by h.checked_at desc limit 1;
 return new;
end $$;
revoke all on function public.ll_baseline() from public, anon;
create trigger ll_freeze before insert on public.ll_optimization_tasks for each row execute function public.ll_baseline();

create function public.ll_ingest(p jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare k text:=p->>'id';
begin
 insert into public.ll_products(id,title,handle,url,description,product_type,vendor,tags,status,created_at,published_at,updated_at,seo_title,seo_description,collections,snapshot)
 values(k,p->>'title',p->>'handle',p->>'onlineStoreUrl',p->>'description',p->>'productType',p->>'vendor',
 array(select jsonb_array_elements_text(p->'tags')),p->>'status',(p->>'createdAt')::timestamptz,(p->>'publishedAt')::timestamptz,
 (p->>'updatedAt')::timestamptz,p#>>'{seo,title}',p#>>'{seo,description}',p->'collections',p)
 on conflict(id) do update set title=excluded.title,handle=excluded.handle,url=excluded.url,description=excluded.description,
 product_type=excluded.product_type,vendor=excluded.vendor,tags=excluded.tags,status=excluded.status,
 published_at=excluded.published_at,updated_at=excluded.updated_at,seo_title=excluded.seo_title,
 seo_description=excluded.seo_description,collections=excluded.collections,snapshot=excluded.snapshot,synced_at=now(),removed_at=null
 where ll_products.updated_at<=excluded.updated_at;
 if not found then return; end if;
 update public.ll_product_variants set removed_at=now() where product_id=k and removed_at is null;
 insert into public.ll_product_variants(id,product_id,title,sku,price,currency,inventory_quantity,inventory_policy)
 select v->>'id',k,v->>'title',v->>'sku',(v->>'price')::numeric,p->>'currency',(v->>'inventoryQuantity')::integer,v->>'inventoryPolicy'
 from jsonb_array_elements(p->'variants') v on conflict(id) do update set
 title=excluded.title,sku=excluded.sku,price=excluded.price,currency=excluded.currency,
 inventory_quantity=excluded.inventory_quantity,inventory_policy=excluded.inventory_policy,removed_at=null,synced_at=now();
 update public.ll_product_images set removed_at=now() where product_id=k and removed_at is null;
 insert into public.ll_product_images(product_id,media_id,url,alt,position)
 select k,v->>'id',v#>>'{image,url}',v->>'alt',n from jsonb_array_elements(p->'media') with ordinality x(v,n)
 on conflict(product_id,media_id) do update set url=excluded.url,alt=excluded.alt,position=excluded.position,removed_at=null;
 update public.ll_product_metafields set removed_at=now() where product_id=k and removed_at is null;
 insert into public.ll_product_metafields(product_id,namespace,key,value_type,value)
 select k,v->>'namespace',v->>'key',v->>'type',v->>'value' from jsonb_array_elements(p->'metafields') v
 on conflict(product_id,namespace,key) do update set value_type=excluded.value_type,value=excluded.value,removed_at=null;
end $$;
revoke all on function public.ll_ingest(jsonb) from public,anon,authenticated;
grant execute on function public.ll_ingest(jsonb) to ll_sync;

create function public.ll_completed() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.state='done' and old.state<>'done' then
   new.completed_at=clock_timestamp();
   select array(select x->>'code'||'/'||coalesce(x->>'status','') from jsonb_array_elements(h.issues) x)
   into strict new.resolved_codes from public.ll_product_health h
   where h.product_id=new.product_id and h.score is not null order by checked_at desc limit 1;
 end if;
 return new;
end $$;
revoke all on function public.ll_completed() from public,anon;
create trigger ll_mark_done before update of state on public.ll_optimization_tasks
 for each row execute function public.ll_completed();

create function public.ll_finish(batch uuid) returns void language plpgsql security invoker set search_path='' as $$
declare wk date:=date_trunc('week',now() at time zone 'Asia/Shanghai')::date;
 target integer;
 age_days integer;
begin
 select weekly_target,(settings->>'min_age_days')::int into strict target,age_days from public.ll_optimization_rules where active;
 insert into public.ll_optimization_history(task_id,run_id,before_data,after_data,before_score,after_score,change_note)
 select t.id,batch,t.baseline,p.snapshot,t.initial_score,h.score,t.note from public.ll_optimization_tasks t
 join public.ll_products p on p.id=t.product_id join public.ll_product_health h on h.product_id=p.id and h.run_id=batch
 where t.state in ('review','done') and not exists
 (select from public.ll_optimization_history x where x.task_id=t.id and x.after_data=p.snapshot and x.after_score=h.score)
 on conflict do nothing;
 insert into public.ll_optimization_tasks(product_id,week_start,fingerprint,source,priority)
 select p.id,wk,h.fingerprint,'weekly',case when h.score<60 then 1 else 2 end
 from public.ll_products p join public.ll_product_health h on h.product_id=p.id and h.run_id=batch
 where p.removed_at is null and p.status='ACTIVE' and p.published_at<=now()-make_interval(days=>age_days)
 and p.published_at is not null and p.published_at<=now()
 and h.score<100 and exists (
   select from jsonb_array_elements(h.issues) x
   where not ((x->>'code'||'/'||coalesce(x->>'status',''))=any(coalesce((
     select d.resolved_codes from public.ll_optimization_tasks d where d.product_id=p.id
     and d.state='done' order by d.completed_at desc limit 1),array[]::text[]))))
 and not exists (select from public.ll_optimization_tasks t where t.product_id=p.id
 and (t.state in ('pending','working','review') or t.week_start=wk))
 order by (h.issues @> '[{"code":"images"}]' or h.issues @> '[{"code":"variants"}]') desc,h.score,
 (select max(t.created_at) from public.ll_optimization_tasks t where t.product_id=p.id) nulls first,p.id
 limit greatest(0,target-(select count(*) from public.ll_optimization_tasks where week_start=wk and source='weekly'))
 on conflict do nothing;
end $$;
revoke all on function public.ll_finish(uuid) from public,anon,authenticated;
grant execute on function public.ll_finish(uuid) to ll_sync;
create view public.ll_catalog with (security_invoker=true) as
select p.id,p.title,p.product_type,p.status,p.url,p.synced_at,
 (select i.url from public.ll_product_images i where i.product_id=p.id and i.removed_at is null order by i.position limit 1) image,
 (select string_agg(v.sku,', ' order by v.id) from public.ll_product_variants v where v.product_id=p.id and v.removed_at is null) sku,
 h.score,h.issues,h.inventory_alerts,h.fingerprint,h.checks,h.version,h.checked_at,p.published_at,
 (select max(t.recorded_at) from public.ll_optimization_history t join public.ll_optimization_tasks x on t.task_id=x.id where x.product_id=p.id) last_edit
from public.ll_products p left join lateral
 (select * from public.ll_product_health where product_id=p.id order by checked_at desc limit 1) h on true
where p.removed_at is null;
revoke all on public.ll_catalog from public,anon,authenticated;
grant select on public.ll_catalog to authenticated;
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
