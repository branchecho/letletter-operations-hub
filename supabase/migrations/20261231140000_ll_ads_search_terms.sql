alter table public.ll_ads_daily add column terms jsonb, add column terms_synced_at timestamptz;
CREATE OR REPLACE FUNCTION public.ll_ads_ingest(p_customer text, p_token text, p_currency text, p_zone text, p_days jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d record; r jsonb; k text; n integer;
begin
 if not exists(select from public.ll_ads_keys s join public.ll_access a on a.user_id=s.owner_id
 where a.enabled and s.customer=p_customer and s.fingerprint=sha256(convert_to(p_token,'UTF8'))) then raise exception 'Forbidden'; end if;
 if p_days is null or jsonb_array_length(p_days)<>30 or length(p_days::text)>5000000 or p_currency !~ '^[A-Z]{3}$' or length(p_zone)>80 then raise exception 'Invalid batch'; end if;
 for d in select * from jsonb_to_recordset(p_days) as t(day date,campaigns jsonb,products jsonb,terms jsonb) loop
  if d.day not between (now() at time zone p_zone)::date-31 and (now() at time zone p_zone)::date-1 or jsonb_typeof(d.campaigns) is distinct from 'array' or jsonb_typeof(d.products) is distinct from 'array' then raise exception 'Invalid day'; end if;
  if d.terms is not null and jsonb_typeof(d.terms) <> 'array' then raise exception 'Invalid terms'; end if;
  for r in select value from jsonb_array_elements(d.terms) loop
   if jsonb_typeof(r->'campaign') is distinct from 'string' or jsonb_typeof(r->'adGroup') is distinct from 'string' then raise exception 'Invalid term context'; end if;
  end loop;
  for r in select value from jsonb_array_elements(d.campaigns || d.products || coalesce(d.terms,'[]'::jsonb)) loop
   if jsonb_typeof(r->'id') is distinct from 'string' or jsonb_typeof(r->'name') is distinct from 'string' then raise exception 'Invalid row'; end if;
   foreach k in array array['cost','clicks','impressions','orders','revenue'] loop
    if jsonb_typeof(r->k) is distinct from 'number' or abs((r->>k)::numeric)>1e15 then raise exception 'Invalid metric'; end if;
   end loop;
  end loop;
 end loop;
 insert into public.ll_ads_daily(customer,day,currency,zone,campaigns,products,terms,terms_synced_at)
 select p_customer,t.day,p_currency,p_zone,t.campaigns,t.products,t.terms,case when t.terms is not null then now() end from jsonb_to_recordset(p_days) as t(day date,campaigns jsonb,products jsonb,terms jsonb)
 on conflict(customer,day) do update set terms=coalesce(excluded.terms,ll_ads_daily.terms),terms_synced_at=coalesce(excluded.terms_synced_at,ll_ads_daily.terms_synced_at),currency=excluded.currency,zone=excluded.zone,campaigns=excluded.campaigns,products=excluded.products,synced_at=now();
 get diagnostics n=row_count;
 return n;
end $function$
;