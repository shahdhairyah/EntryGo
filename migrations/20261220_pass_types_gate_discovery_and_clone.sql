begin;
-- Gate terminal discovers permitted sessions by the same gate code used for scans.
do $$
declare src text;
begin
 select pg_get_functiondef('public.gp_gate_join(text)'::regprocedure) into src;
 if position('''counts'', public.gp_counts(e.id)' in src)=0 then raise exception 'Gate join definition changed'; end if;
 execute replace(src,'''counts'', public.gp_counts(e.id)',
 '''sessions'',(select coalesce(json_agg(json_build_object(''id'',s.id,''title'',s.title,''starts_at'',s.starts_at,''ends_at'',s.ends_at) order by s.starts_at,s.title),''[]''::json) from public.gp_sessions s where s.event_id=e.id),''counts'',public.gp_counts(e.id)');
end $$;
-- Duplicate only the type catalog; event records, attendees, QR tokens and admission logs are never copied.
create or replace function public.gp_clone_pass_types(p_source uuid,p_destination uuid)
returns integer language plpgsql security invoker set search_path='' as $$
declare copied integer;
begin
 if p_source=p_destination or not public.gp_team_permission(p_source,'read') or public.gp_team_role(p_destination) not in ('owner','admin') then
 raise exception 'Not authorised to duplicate pass configuration' using errcode='42501'; end if;
 perform 1 from public.gp_events where id=p_destination for update;
 update public.gp_pass_types set is_default=false where event_id=p_destination and is_default;
 insert into public.gp_pass_types(event_id,name,description,color,access_notes,capacity,is_active,is_default,sort_order,gate_allowed)
 select p_destination,name,description,color,access_notes,capacity,is_active,is_default,sort_order,gate_allowed from public.gp_pass_types where event_id=p_source
 on conflict(event_id,name) do update set description=excluded.description,color=excluded.color,access_notes=excluded.access_notes,capacity=excluded.capacity,is_active=excluded.is_active,is_default=excluded.is_default,sort_order=excluded.sort_order,gate_allowed=excluded.gate_allowed;
 get diagnostics copied=row_count;return copied;
end $$;
revoke all on function public.gp_clone_pass_types(uuid,uuid) from public,anon;
grant execute on function public.gp_clone_pass_types(uuid,uuid) to authenticated;
commit;