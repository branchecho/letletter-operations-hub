-- Review locally. Requires the existing ll_ catalog, access and channels migrations.
begin;
create table public.ll_url_reviews(
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.ll_products(id),
  source text not null check(source in ('search','analytics')),
  old_url text not null check(old_url ~ '^https://(www\.)?letletter\.com/products/[^/?#]+$'),
  current_url text not null check(current_url ~ '^https://(www\.)?letletter\.com/products/[^/?#]+$'),
  evidence text not null check(length(trim(evidence)) between 1 and 2000),
  confirmed boolean not null default false,
  recorded_at timestamptz not null default now(),
  recorded_by uuid not null default auth.uid(),
  check(old_url<>current_url)
);
create index ll_url_review_source on public.ll_url_reviews(source,old_url,recorded_at desc);
create table public.ll_change_events(
 id uuid primary key default gen_random_uuid(),
 product_id text not null references public.ll_products(id),
 changed_on date not null check(changed_on<=current_date),
 field_name text not null check(length(trim(field_name)) between 1 and 120),
 old_content text not null, new_content text not null, reason text not null check(length(trim(reason))>0),
 baseline jsonb not null check(jsonb_typeof(baseline)='object'),
 recorded_by uuid not null default auth.uid(),
 recorded_at timestamptz not null default now(),
 check(old_content<>new_content)
);
create index ll_changes_product on public.ll_change_events(product_id,changed_on desc);
do $$
declare t text;
begin
 foreach t in array array['ll_url_reviews','ll_change_events'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('alter table public.%I force row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy ll_read on public.%I for select to authenticated using
    (exists(select from public.ll_access where user_id=(select auth.uid()) and enabled))',t);
  execute format('create policy ll_append on public.%I for insert to authenticated with check
    (recorded_by=(select auth.uid()) and exists(select from public.ll_access where user_id=(select auth.uid()) and enabled))',t);
 end loop;
end $$;
grant insert(product_id,changed_on,field_name,old_content,new_content,reason,baseline) on public.ll_change_events to authenticated;
grant insert(product_id,source,old_url,current_url,evidence,confirmed) on public.ll_url_reviews to authenticated;
create function public.ll_review_url(pid text, platform text, old_path text, new_path text, proof text, approved boolean)
returns void language plpgsql security invoker set search_path='' as $$
declare k text;
begin
 if not exists(select from public.ll_products where id=pid and url=new_path and removed_at is null)
 then raise exception 'Verify product URL'; end if;
 insert into public.ll_url_reviews(product_id,source,old_url,current_url,evidence,confirmed) values(pid,platform,old_path,new_path,proof,approved);
 k:='url:'||substring(old_path from '/products/([^/]+)$');
 if approved then
 insert into public.ll_links(source,external_key,product_id) values(platform,k,pid)
 on conflict(source,external_key) do update set product_id=excluded.product_id;
 else
 delete from public.ll_links where source=platform and external_key=k and product_id=pid;
 end if;
end $$;
revoke all on function public.ll_review_url(text,text,text,text,text,boolean) from public, anon;
grant execute on function public.ll_review_url(text,text,text,text,text,boolean) to authenticated;
commit;
