-- REVIEW ONLY. Single shop. Requires ll_access. No credentials, no wp_ changes.
begin;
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
commit;

