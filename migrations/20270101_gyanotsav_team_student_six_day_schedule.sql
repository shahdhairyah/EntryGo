create or replace function public.gp_create_team_student_schedule(p_event uuid, p_sessions jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  ev public.gp_events;
  team_type public.gp_pass_types;
  item jsonb;
  new_session uuid;
  v_title text;
  v_start timestamptz;
  v_end timestamptz;
  created integer := 0;
  expected text[] := array['Morning','Afternoon','Evening','Dinner'];
  day_no integer;
  slot_name text;
begin
  if auth.uid() is null or not public.gp_team_permission(p_event,'programme') then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  select * into ev from public.gp_events where id=p_event for update;
  if not found then raise exception 'Event unavailable'; end if;
  if jsonb_typeof(p_sessions) <> 'array' or jsonb_array_length(p_sessions) <> 24 then
    raise exception 'Exactly 24 session checkpoints are required';
  end if;
  select * into team_type from public.gp_pass_types
  where event_id=p_event
    and lower(regexp_replace(trim(name),'[[:space:]-]+','_','g'))='team_student'
    and is_active
  limit 1;
  if not found then raise exception 'Create an active pass type named team_student first'; end if;
  if exists(select 1 from public.gp_sessions where event_id=p_event and title ~ '^Gyanotsav Day [1-6] · (Morning|Afternoon|Evening|Dinner)$') then
    raise exception 'A Gyanotsav six-day team schedule already exists';
  end if;
  for item in select value from jsonb_array_elements(p_sessions)
  loop
    v_title := item->>'title';
    v_start := (item->>'starts_at')::timestamptz;
    v_end := (item->>'ends_at')::timestamptz;
    if v_title !~ '^Gyanotsav Day [1-6] · (Morning|Afternoon|Evening|Dinner)$' or v_start is null or v_end is null or v_end<=v_start then
      raise exception 'Invalid session checkpoint payload';
    end if;
    day_no := substring(v_title from '^Gyanotsav Day ([1-6])')::integer;
    slot_name := substring(v_title from '· (Morning|Afternoon|Evening|Dinner)$');
    if (select count(*) from jsonb_array_elements(p_sessions) x where x->>'title'=v_title) <> 1 then
      raise exception 'Duplicate checkpoint: %',v_title;
    end if;
    if ev.starts_at is not null and v_start<ev.starts_at then raise exception 'A checkpoint starts before the event'; end if;
    if ev.ends_at is not null and v_end>ev.ends_at then raise exception 'A checkpoint ends after the event'; end if;
    insert into public.gp_sessions(event_id,title,starts_at,ends_at,venue,speaker,notes)
    values(p_event,v_title,v_start,v_end,'','',
      'Six-day Gyanotsav team_student pass checkpoint. Day '||day_no||' · '||slot_name||'.')
    returning id into new_session;
    insert into public.gp_session_pass_types(session_id,event_id,pass_type_id)
    values(new_session,p_event,team_type.id);
    created := created+1;
  end loop;
  return jsonb_build_object('status','created','count',created,'pass_type','team_student');
end;
$function$;
revoke all on function public.gp_create_team_student_schedule(uuid,jsonb) from public;
grant execute on function public.gp_create_team_student_schedule(uuid,jsonb) to authenticated;