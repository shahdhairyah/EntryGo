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

-- Team-student passes are admitted per assigned session, without a separate
-- main-event scan. All other pass types retain the existing main-check-in rule.
create or replace function public.gp_session_scan(p_code text,p_session uuid,p_token text,p_gate text default 'Session')
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  ev public.gp_events;
  sess public.gp_sessions;
  credential public.gp_passes;
  result public.gp_session_admissions;
  is_team_student boolean := false;
  has_session_policy boolean := false;
begin
  select * into ev from public.gp_events where gate_code=public.gp_norm_code(p_code);
  if not found then return json_build_object('status','bad_code'); end if;
  if ev.lifecycle_mode<>'published' or (ev.ends_at is not null and ev.ends_at<=now()) then
    return json_build_object('status','event_closed');
  end if;
  select * into sess from public.gp_sessions where id=p_session and event_id=ev.id;
  if not found then return json_build_object('status','unknown_session'); end if;
  select * into credential from public.gp_passes where token=p_token and event_id=ev.id and length(p_token)>=32;
  if not found then return json_build_object('status','unknown'); end if;
  select exists(select 1 from public.gp_pass_types t where t.event_id=ev.id
    and lower(regexp_replace(trim(t.name),'[[:space:]-]+','_','g'))='team_student'
    and t.name=credential.tier) into is_team_student;
  if not is_team_student and not exists(select 1 from public.gp_scans where pass_id=credential.id and is_first) then
    return json_build_object('status','event_checkin_required','name',credential.name,'tier',credential.tier);
  end if;
  if exists(select 1 from public.gp_pass_types where event_id=ev.id and name=credential.tier and not gate_allowed) then
    return json_build_object('status','access_denied','name',credential.name,'tier',credential.tier);
  end if;
  select exists(select 1 from public.gp_session_pass_types where session_id=sess.id) into has_session_policy;
  if is_team_student and not exists(
    select 1 from public.gp_session_pass_types a join public.gp_pass_types t on t.id=a.pass_type_id
    where a.session_id=sess.id and a.event_id=ev.id and t.id in (
      select id from public.gp_pass_types where event_id=ev.id and name=credential.tier
    )
  ) then
    return json_build_object('status','access_denied','name',credential.name,'tier',credential.tier);
  end if;
  if has_session_policy and not exists(
    select 1 from public.gp_session_pass_types a join public.gp_pass_types t on t.id=a.pass_type_id
    where a.session_id=sess.id and a.event_id=ev.id and t.name=credential.tier
  ) then
    return json_build_object('status','access_denied','name',credential.name,'tier',credential.tier);
  end if;
  insert into public.gp_session_admissions(event_id,session_id,pass_id,gate)
  values(ev.id,sess.id,credential.id,left(coalesce(p_gate,'Session'),40))
  on conflict(session_id,pass_id) do nothing returning * into result;
  if found then return json_build_object('status','ok','name',credential.name,'tier',credential.tier,'scanned_at',result.scanned_at,'gate',result.gate); end if;
  select * into result from public.gp_session_admissions where session_id=sess.id and pass_id=credential.id;
  return json_build_object('status','dup','name',credential.name,'tier',credential.tier,'first_at',result.scanned_at,'first_gate',result.gate);
end;
$function$;


-- Provision the dedicated pass category for the current CVMU Gyanotsav event.
-- Existing Student, Student Team, Teacher and other pass types are untouched.
insert into public.gp_pass_types(event_id,name,description,color,access_notes,capacity,is_active,is_default,sort_order,gate_allowed)
select e.id,'team_student','Six-day team student pass with session-based access.','#4757D5',
  'Access is granted only to assigned Gyanotsav sessions.',null,true,false,100,true
from public.gp_events e
where e.id='a0ad5ae8-dc7b-4af4-b7a8-2f84f5157d48'::uuid
and not exists(select 1 from public.gp_pass_types t where t.event_id=e.id
  and lower(regexp_replace(trim(t.name),'[[:space:]-]+','_','g'))='team_student');
