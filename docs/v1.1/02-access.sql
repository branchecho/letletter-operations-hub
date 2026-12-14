-- V1.1 独立迁移，仅在阶段四对目标项目执行一次。已有同名表时中止。
begin;
create table public.ll_access (
 user_id uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default false,
 granted_at timestamptz not null default now()
);
alter table public.ll_access enable row level security;
alter table public.ll_access force row level security;
revoke all privileges on table public.ll_access from public,anon,authenticated;
grant select (user_id,enabled) on public.ll_access to authenticated;
create policy ll_read_own_active on public.ll_access
 for select to authenticated
 using (enabled and user_id=(select auth.uid())
 and coalesce((select auth.jwt())->>'is_anonymous','true')='false');
-- INSERT / UPDATE / DELETE 无 grant、无 policy，仅可信管理员可维护。
commit;
