begin;
alter table public.integration_settings add column last_success_at timestamptz,
 add column last_attempt_at timestamptz, add column failure_code text;
create table public.operation_issues (
 id uuid primary key default gen_random_uuid(),
 fingerprint text unique not null,
 source text not null,
 product_id uuid references public.products on delete set null,
 page_url text,
 kind text not null,
 description text not null,
 detected_at timestamptz not null default now(),
 priority text not null check (priority in ('high','medium','low')),
 suggestion text,
 status text not null default 'open' check (status in ('open','deferred','done')),
 completed_at timestamptz,
 check ((status='done')=(completed_at is not null))
);
create index on public.operation_issues(status,priority,detected_at desc);
create index on public.operation_issues(product_id);
create table public.optimization_windows (
 history_id uuid not null references public.product_optimization_history on delete cascade,
 days smallint not null check(days in (7,14,30)),
 phase text not null check(phase in ('before','after')),
 source text not null,
 observed_at timestamptz,
 metrics jsonb,
 primary key(history_id,days,phase,source)
);
alter table public.operation_issues enable row level security;
alter table public.optimization_windows enable row level security;
revoke all on public.operation_issues,public.optimization_windows from anon,authenticated;
grant select on public.operation_issues,public.optimization_windows to authenticated;
create policy read_issues on public.operation_issues for select to authenticated
 using ((auth.jwt()->'app_metadata'->>'letletter_role')='operator');
create policy read_windows on public.optimization_windows for select to authenticated
 using ((auth.jwt()->'app_metadata'->>'letletter_role')='operator');
commit;
