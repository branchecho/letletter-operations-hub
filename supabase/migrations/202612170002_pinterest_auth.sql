begin;
create schema ll_private;
revoke all on schema ll_private from public,anon,authenticated,service_role;
grant usage on schema ll_private to ll_pinterest;
create table ll_private.ll_pinterest_auth (
 singleton boolean primary key default true check(singleton),
 ciphertext text not null check(length(ciphertext) between 96 and 16384),
 updated_at timestamptz not null default now()
);
revoke all on ll_private.ll_pinterest_auth from public,anon,authenticated,service_role;
alter table ll_private.ll_pinterest_auth enable row level security;
alter table ll_private.ll_pinterest_auth force row level security;
create policy ll_token_read on ll_private.ll_pinterest_auth for select to ll_pinterest using (singleton);
create policy ll_token_init on ll_private.ll_pinterest_auth for insert to ll_pinterest with check(singleton);
create policy ll_token_rotate on ll_private.ll_pinterest_auth for update to ll_pinterest using(singleton) with check(singleton);
grant select,insert(ciphertext),update(ciphertext,updated_at) on ll_private.ll_pinterest_auth to ll_pinterest;
commit;
