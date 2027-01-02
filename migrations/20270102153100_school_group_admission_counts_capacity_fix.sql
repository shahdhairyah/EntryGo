
create or replace function public.gp_counts(p_event uuid) returns json
language sql stable security definer set search_path='' as $$
 select json_build_object(
  'total',(select count(*) from public.gp_passes where event_id=p_event)
   +(select coalesce(sum(g.entry_capacity),0) from public.gp_school_groups g
      where g.event_id=p_event and g.status='approved'),
  'checked',(select count(*) from public.gp_scans where event_id=p_event and is_first)
   +(select count(*) from public.gp_school_scans where event_id=p_event)
   +(select coalesce(sum(gs.admitted_count),0) from public.gp_school_group_scans gs where gs.event_id=p_event),
  'bounced',(select count(*) from public.gp_scans where event_id=p_event and not is_first)
 );
$$;
