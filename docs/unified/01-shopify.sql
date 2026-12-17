begin;
lock table public.ll_optimization_rules in share row exclusive mode;
with old as (update public.ll_optimization_rules set active=false where active returning *)
insert into public.ll_optimization_rules(version,settings,weekly_target,active)
select version+1,settings||'{"min_age_days":14,"algorithm":2}'::jsonb,weekly_target,true from old;
create or replace function public.ll_finish(batch uuid) returns void language plpgsql security invoker set search_path='' as $$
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
 select p.id,wk,h.fingerprint,'weekly',case when (h.issues @> '[{"code":"images"}]' or h.issues @> '[{"code":"variants"}]' or h.issues @> '[{"code":"title"}]') or h.score<60 then 1 else 2 end
 from public.ll_products p join public.ll_product_health h on h.product_id=p.id and h.run_id=batch
 where p.removed_at is null and p.status='ACTIVE' and (p.published_at<=now()-make_interval(days=>age_days) or (h.issues @> '[{"code":"images"}]' or h.issues @> '[{"code":"variants"}]' or h.issues @> '[{"code":"title"}]'))
 and p.published_at is not null and p.published_at<=now()
 and h.score<100 and exists (
   select from jsonb_array_elements(h.issues) x
   where not ((x->>'code'||'/'||coalesce(x->>'status',''))=any(coalesce((
     select d.resolved_codes from public.ll_optimization_tasks d where d.product_id=p.id
     and d.state='done' order by d.completed_at desc limit 1),array[]::text[]))))
 and not exists (select from public.ll_optimization_tasks t where t.product_id=p.id
 and (t.state in ('pending','working','review') or t.week_start=wk))
 order by (h.issues @> '[{"code":"images"}]' or h.issues @> '[{"code":"variants"}]' or h.issues @> '[{"code":"title"}]') desc,h.score,
 (select max(t.created_at) from public.ll_optimization_tasks t where t.product_id=p.id) nulls first,p.id
 limit greatest(0,target-(select count(*) from public.ll_optimization_tasks where week_start=wk and source='weekly'))
 on conflict do nothing;
end $$;
revoke all on function public.ll_finish(uuid) from public,anon,authenticated;
grant execute on function public.ll_finish(uuid) to ll_sync;

create function public.ll_publish_rules(expected integer, rules jsonb, tolerance numeric, target integer, min_days integer)
returns integer language plpgsql security definer set search_path='' as $$
declare cfg jsonb; k text; r jsonb;
begin
 if not exists(select from public.ll_access where user_id=auth.uid() and enabled)
    or coalesce((auth.jwt()->>'is_anonymous')::boolean,true) then
   raise exception 'Denied';
 end if;
 perform pg_advisory_xact_lock(7312052);
 select settings into strict cfg from public.ll_optimization_rules where active and version=expected;
 if min_days is null or min_days not between 0 and 3650 or tolerance is null or tolerance not between 0 and 1 or target is null or target not between 1 and 100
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
 values(expected+1,cfg||jsonb_build_object('min_age_days',min_days,'fields',rules,'tolerance_cm',tolerance),target,true);
 return expected+1;
end $$;
revoke all on function public.ll_publish_rules(integer,jsonb,numeric,integer,integer) from public,anon,ll_sync;
grant execute on function public.ll_publish_rules(integer,jsonb,numeric,integer,integer) to authenticated;

notify pgrst,'reload schema';
commit;
