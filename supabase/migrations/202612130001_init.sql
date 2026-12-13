begin;
set local search_path = public;
create table products (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  shopify_product_id text unique,
  title text not null,
  handle text unique,
  page_url text unique,
  seo_title text,
  seo_description text,
  description text,
  collections text[],
  published_at timestamptz,
  status text
);
alter table products enable row level security;
revoke all on products from anon, authenticated;
grant select on products to authenticated;
create policy operator_read on products for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table product_variants (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  product_id uuid not null references products on delete cascade,
  shopify_variant_id text unique not null,
  sku text,
  price numeric(14,2),
  currency text,
  unique(product_id,id)
);
alter table product_variants enable row level security;
revoke all on product_variants from anon, authenticated;
grant select on product_variants to authenticated;
create policy operator_read on product_variants for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table product_media (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  product_id uuid not null references products on delete cascade,
  url text not null,
  alt_text text,
  unique(product_id,url)
);
alter table product_media enable row level security;
revoke all on product_media from anon, authenticated;
grant select on product_media to authenticated;
create policy operator_read on product_media for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table product_metafields (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  product_id uuid not null references products on delete cascade,
  namespace text not null,
  key text not null,
  value jsonb,
  unique(product_id,namespace,key)
);
alter table product_metafields enable row level security;
revoke all on product_metafields from anon, authenticated;
grant select on product_metafields to authenticated;
create policy operator_read on product_metafields for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table scoring_rules (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  version integer unique not null,
  weights integer[] not null check(array_length(weights,1)=8 and array_ndims(weights)=1 and array_lower(weights,1)=1 and array_position(weights,null) is null and 0<=all(weights) and weights[1]+weights[2]+weights[3]+weights[4]+weights[5]+weights[6]+weights[7]+weights[8]=100),
  active boolean default false
);
alter table scoring_rules enable row level security;
revoke all on scoring_rules from anon, authenticated;
grant select on scoring_rules to authenticated;
create policy operator_read on scoring_rules for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table product_health_scores (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  product_id uuid not null references products on delete cascade,
  rule_id uuid not null references scoring_rules,
  score integer check (score between 0 and 100) not null,
  breakdown jsonb,
  unique(product_id,created_at,rule_id)
);
alter table product_health_scores enable row level security;
revoke all on product_health_scores from anon, authenticated;
grant select on product_health_scores to authenticated;
create policy operator_read on product_health_scores for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table product_health_issues (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  score_id uuid not null references product_health_scores on delete cascade,
  code text not null,
  detail text,
  unique(score_id,code)
);
alter table product_health_issues enable row level security;
revoke all on product_health_issues from anon, authenticated;
grant select on product_health_issues to authenticated;
create policy operator_read on product_health_issues for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table product_optimization_tasks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  product_id uuid not null references products on delete cascade unique,
  priority text,
  status text,
  note text,
  updated_at timestamptz default now()
);
alter table product_optimization_tasks enable row level security;
revoke all on product_optimization_tasks from anon, authenticated;
grant select on product_optimization_tasks to authenticated;
create policy operator_read on product_optimization_tasks for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table product_optimization_history (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  task_id uuid not null references product_optimization_tasks on delete cascade,
  before_score integer check(before_score between 0 and 100),
  after_score integer check(after_score between 0 and 100),
  note text,
  status text,
  priority text,
  optimized_at timestamptz default now()
);
alter table product_optimization_history enable row level security;
revoke all on product_optimization_history from anon, authenticated;
grant select on product_optimization_history to authenticated;
create policy operator_read on product_optimization_history for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table gmc_product_status (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  product_id uuid not null references products on delete cascade,
  variant_id uuid,
  feed_item_id text not null unique,
  status text,
  issues jsonb,
  foreign key(product_id,variant_id) references product_variants(product_id,id)
);
alter table gmc_product_status enable row level security;
revoke all on gmc_product_status from anon, authenticated;
grant select on gmc_product_status to authenticated;
create policy operator_read on gmc_product_status for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table gmc_daily_metrics (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  feed_item_id text not null references gmc_product_status(feed_item_id),
  day date not null,
  clicks bigint default 0,
  impressions bigint default 0,
  unique(day,feed_item_id)
);
alter table gmc_daily_metrics enable row level security;
revoke all on gmc_daily_metrics from anon, authenticated;
grant select on gmc_daily_metrics to authenticated;
create policy operator_read on gmc_daily_metrics for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table gsc_daily_metrics (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  product_id uuid references products on delete set null,
  page_url text not null,
  day date not null,
  clicks bigint default 0,
  impressions bigint default 0,
  unique(day,page_url)
);
alter table gsc_daily_metrics enable row level security;
revoke all on gsc_daily_metrics from anon, authenticated;
grant select on gsc_daily_metrics to authenticated;
create policy operator_read on gsc_daily_metrics for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table gsc_query_metrics (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  day date not null,
  page_url text not null,
  query text not null,
  clicks bigint default 0,
  impressions bigint default 0,
  avg_position numeric,
  unique(day,page_url,query),
  foreign key(day,page_url) references gsc_daily_metrics(day,page_url) on delete cascade
);
alter table gsc_query_metrics enable row level security;
revoke all on gsc_query_metrics from anon, authenticated;
grant select on gsc_query_metrics to authenticated;
create policy operator_read on gsc_query_metrics for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table ga4_daily_metrics (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  day date not null unique,
  users bigint,
  sessions bigint,
  conversions bigint,
  revenue numeric
);
alter table ga4_daily_metrics enable row level security;
revoke all on ga4_daily_metrics from anon, authenticated;
grant select on ga4_daily_metrics to authenticated;
create policy operator_read on ga4_daily_metrics for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table pinterest_boards (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  board_id text not null unique,
  name text
);
alter table pinterest_boards enable row level security;
revoke all on pinterest_boards from anon, authenticated;
grant select on pinterest_boards to authenticated;
create policy operator_read on pinterest_boards for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table pinterest_pins (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  pin_id text not null unique,
  board_id uuid references pinterest_boards,
  product_id uuid references products,
  url text,
  metrics jsonb
);
alter table pinterest_pins enable row level security;
revoke all on pinterest_pins from anon, authenticated;
grant select on pinterest_pins to authenticated;
create policy operator_read on pinterest_pins for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table weekly_reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  week_start date not null unique,
  report jsonb not null
);
alter table weekly_reports enable row level security;
revoke all on weekly_reports from anon, authenticated;
grant select on weekly_reports to authenticated;
create policy operator_read on weekly_reports for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table sync_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  platform text not null,
  status text not null,
  finished_at timestamptz,
  row_count integer,
  summary text
);
alter table sync_logs enable row level security;
revoke all on sync_logs from anon, authenticated;
grant select on sync_logs to authenticated;
create policy operator_read on sync_logs for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create table integration_settings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  platform text not null unique,
  enabled boolean default false,
  schedule text,
  last_status text
);
alter table integration_settings enable row level security;
revoke all on integration_settings from anon, authenticated;
grant select on integration_settings to authenticated;
create policy operator_read on integration_settings for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'letletter_role') = 'operator');

create unique index one_active_rule on scoring_rules(active) where active;
insert into scoring_rules(version,weights,active) values (1,array[15,15,20,15,10,10,5,10],true);
create index on product_variants(sku);
create index on product_optimization_history(task_id);
create index on gmc_product_status(product_id);
create index on gmc_daily_metrics(feed_item_id);
create index on gsc_daily_metrics(product_id);
create index on pinterest_pins(product_id);
create index on pinterest_pins(board_id);
create index on sync_logs(platform,created_at desc);
create index on product_optimization_tasks(status,priority);
create index on product_health_scores(rule_id);
commit;
