-- Run after migration.DRAFT.sql in an isolated database only.
begin;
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
commit;
