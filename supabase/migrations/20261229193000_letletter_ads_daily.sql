create table public.ll_ads_keys (
 owner_id uuid primary key references auth.users on delete cascade,
 customer text not null check(customer ~ '^[0-9]{10}$'),
 fingerprint bytea unique not null
);
create table public.ll_ads_daily (
 customer text not null, day date not null, currency text not null, zone text not null,
 campaigns jsonb not null, products jsonb not null, synced_at timestamptz not null default now(),
 primary key(customer,day)
);
alter table public.ll_ads_keys enable row level security;
alter table public.ll_ads_daily enable row level security;
revoke all on public.ll_ads_keys,public.ll_ads_daily from public,anon,authenticated;
grant select on public.ll_ads_daily to authenticated;
create policy ads_members on public.ll_ads_daily for select to authenticated using (
 (auth.jwt()->>'is_anonymous')='false' and exists(select from public.ll_access where user_id=auth.uid() and enabled)
);
create function public.ll_ads_rotate(p_customer text,p_token text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if (auth.jwt()->>'is_anonymous') is distinct from 'false' or not exists(select from public.ll_access where user_id=auth.uid() and enabled) then raise exception 'Forbidden'; end if;
 delete from public.ll_ads_keys where owner_id=auth.uid();
 if p_token is not null then
   if p_token !~ '^[a-f0-9]{64}$' then raise exception 'Invalid key'; end if;
   insert into public.ll_ads_keys values(auth.uid(),p_customer,sha256(convert_to(p_token,'UTF8')));
 end if;
end $$;
revoke all on function public.ll_ads_rotate(text,text) from public,anon,authenticated;
grant execute on function public.ll_ads_rotate(text,text) to authenticated;

create function public.ll_ads_ingest(p_customer text,p_token text,p_currency text,p_zone text,p_days jsonb) returns int
language plpgsql security definer set search_path='' as $$
declare d record; r jsonb; k text; n integer;
begin
 if not exists(select from public.ll_ads_keys s join public.ll_access a on a.user_id=s.owner_id
 where a.enabled and s.customer=p_customer and s.fingerprint=sha256(convert_to(p_token,'UTF8'))) then raise exception 'Forbidden'; end if;
 if p_days is null or jsonb_array_length(p_days)<>30 or length(p_days::text)>5000000 or p_currency !~ '^[A-Z]{3}$' or length(p_zone)>80 then raise exception 'Invalid batch'; end if;
 for d in select * from jsonb_to_recordset(p_days) as t(day date,campaigns jsonb,products jsonb) loop
  if d.day not between (now() at time zone p_zone)::date-31 and (now() at time zone p_zone)::date-1 or jsonb_typeof(d.campaigns) is distinct from 'array' or jsonb_typeof(d.products) is distinct from 'array' then raise exception 'Invalid day'; end if;
  for r in select value from jsonb_array_elements(d.campaigns || d.products) loop
   if jsonb_typeof(r->'id') is distinct from 'string' or jsonb_typeof(r->'name') is distinct from 'string' then raise exception 'Invalid row'; end if;
   foreach k in array array['cost','clicks','impressions','orders','revenue'] loop
    if jsonb_typeof(r->k) is distinct from 'number' or abs((r->>k)::numeric)>1e15 then raise exception 'Invalid metric'; end if;
   end loop;
  end loop;
 end loop;
 insert into public.ll_ads_daily(customer,day,currency,zone,campaigns,products)
 select p_customer,t.day,p_currency,p_zone,t.campaigns,t.products from jsonb_to_recordset(p_days) as t(day date,campaigns jsonb,products jsonb)
 on conflict(customer,day) do update set currency=excluded.currency,zone=excluded.zone,campaigns=excluded.campaigns,products=excluded.products,synced_at=now();
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function public.ll_ads_ingest(text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.ll_ads_ingest(text,text,text,text,jsonb) to anon;