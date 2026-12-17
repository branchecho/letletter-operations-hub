begin;
-- Preserve the initial misattributed import without exposing it to the UI or collectors.
lock table public.ll_channel_runs, public.ll_channel_data in share row exclusive mode;
create policy ll_visible_sources on public.ll_channel_data as restrictive for select to authenticated
using(source in ('merchant','analytics','search','pinterest'));
create policy ll_visible_sources on public.ll_channel_runs as restrictive for select to authenticated
using(source in ('merchant','analytics','search','pinterest'));
do $$
begin
 if exists(select from public.ll_channel_runs where source='analytics' and
     (until_day <> date '2026-12-15' or status <> 'success')) then
    raise exception 'Review newly imported Analytics batches';
 end if;
 update public.ll_channel_data set source='quarantine_analytics_initial' where source='analytics';
 update public.ll_channel_runs set source='quarantine_analytics_initial' where source='analytics';
end $$;
commit;
