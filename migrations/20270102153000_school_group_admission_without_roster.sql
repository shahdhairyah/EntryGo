
begin;

create table if not exists public.gp_school_group_scans (
 id bigint generated always as identity primary key,
 event_id uuid not null,
 group_id uuid not null,
 admitted_count integer not null check(admitted_count >= 1),
 gate text not null default 'Gate',
 device text not null default '',
 scanned_at timestamptz not null default now(),
 foreign key(event_id,group_id) references public.gp_school_groups(event_id,id) on delete cascade,
 unique(group_id)
);
create index if not exists gp_school_group_scans_event_idx on public.gp_school_group_scans(event_id,scanned_at desc);
alter table public.gp_school_group_scans enable row level security;
revoke all on public.gp_school_group_scans from public,anon,authenticated;

create or replace function public.gp_school_group_list(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare e public.gp_events;
begin
 if auth.uid() is null or not public.gp_team_permission(p_event,'registrations') then
  raise exception 'Not authorised' using errcode='42501';
 end if;
 select * into e from public.gp_events where id=p_event;
 if not found then raise exception 'Event unavailable'; end if;
 return jsonb_build_object(
  'approval_mode',e.school_approval_mode,
  'groups',coalesce((
   select jsonb_agg(jsonb_build_object(
    'id',g.id,'school_name',g.school_name,'school_email',g.school_email,'school_phone',g.school_phone,
    'city',g.city,'district',g.district,'entry_capacity',g.entry_capacity,'status',g.status,'created_at',g.created_at,
    'teacher_count',(select count(*) from public.gp_school_teachers t where t.group_id=g.id),
    'checked_in_count',
      (select count(*) from public.gp_school_scans x where x.group_id=g.id)
      +coalesce((select gs.admitted_count from public.gp_school_group_scans gs where gs.group_id=g.id),0)
   ) order by g.created_at desc)
   from public.gp_school_groups g where g.event_id=p_event
  ),'[]'::jsonb),
  'totals',jsonb_build_object(
   'schools',(select count(*) from public.gp_school_groups where event_id=p_event),
   'teachers',(select count(*) from public.gp_school_teachers where event_id=p_event),
   'entries',(select coalesce(sum(entry_capacity),0) from public.gp_school_groups where event_id=p_event and status='approved'),
   'checked_in',
    (select count(*) from public.gp_school_scans where event_id=p_event)
    +(select coalesce(sum(admitted_count),0) from public.gp_school_group_scans where event_id=p_event),
   'pending',(select count(*) from public.gp_school_groups where event_id=p_event and status='pending')
  )
 );
end;
$$;

create or replace function public.gp_school_group_detail(p_event uuid,p_group uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare g public.gp_school_groups;
begin
 if auth.uid() is null or not public.gp_team_permission(p_event,'registrations') then
  raise exception 'Not authorised' using errcode='42501';
 end if;
 select * into g from public.gp_school_groups where event_id=p_event and id=p_group;
 if not found then raise exception 'School record unavailable' using errcode='P0002'; end if;
 return jsonb_build_object(
  'group',to_jsonb(g),
  'teachers',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at)
    from public.gp_school_teachers t where t.event_id=p_event and t.group_id=p_group),'[]'::jsonb),
  'admitted_count',
    (select count(*) from public.gp_school_scans where event_id=p_event and group_id=p_group)
    +coalesce((select gs.admitted_count from public.gp_school_group_scans gs where gs.event_id=p_event and gs.group_id=p_group),0),
  'group_scan',(select to_jsonb(gs) from public.gp_school_group_scans gs where gs.event_id=p_event and gs.group_id=p_group)
 );
end;
$$;

create or replace function public.gp_school_group_create(
 p_event uuid,p_group uuid,p_school jsonb,p_teachers jsonb,p_students jsonb
) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare e public.gp_events;g public.gp_school_groups;v jsonb;mode text;capacity integer;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 select * into e from public.gp_events
  where id=p_event and public.gp_team_permission(p_event,'registrations') for update;
 if not found then raise exception 'Not authorised' using errcode='42501'; end if;
 if p_group is null or jsonb_typeof(p_school)<>'object' or jsonb_typeof(p_teachers)<>'array'
  or jsonb_typeof(coalesce(p_students,'[]'::jsonb))<>'array' then
  raise exception 'Invalid school payload';
 end if;
 if jsonb_array_length(coalesce(p_students,'[]'::jsonb))<>0 then
  raise exception 'Student rosters are disabled. Enter only the total group size.';
 end if;
 capacity:=nullif(p_school->>'entry_capacity','')::integer;
 mode:=coalesce(e.school_approval_mode,'manual');
 if nullif(btrim(p_school->>'school_name'),'') is null then raise exception 'Enter the school name'; end if;
 if capacity not between 1 and 2000 then raise exception 'Group size must be between 1 and 2,000'; end if;
 if jsonb_array_length(p_teachers)>50 then raise exception 'A school group can have up to 50 teachers'; end if;
 if mode='automatic' and e.max_attendees is not null and
  (select count(*) from public.gp_passes where event_id=p_event)
  +(select count(*) from public.gp_registrations where event_id=p_event and status='approved' and payment_status='pending')
  +(select coalesce(sum(entry_capacity),0) from public.gp_school_groups where event_id=p_event and status='approved')
  +capacity>e.max_attendees
 then raise exception 'Not enough event capacity for this school group'; end if;
 insert into public.gp_school_groups(
  id,event_id,school_name,school_email,school_phone,school_address,city,district,
  representative_name,representative_email,representative_phone,entry_capacity,status,notes,files,created_by
 ) values(
  p_group,p_event,left(btrim(p_school->>'school_name'),180),left(coalesce(p_school->>'school_email',''),254),
  left(coalesce(p_school->>'school_phone',''),40),left(coalesce(p_school->>'school_address',''),500),
  left(coalesce(p_school->>'city',''),100),left(coalesce(p_school->>'district',''),100),
  left(coalesce(p_school->>'representative_name',''),120),left(coalesce(p_school->>'representative_email',''),254),
  left(coalesce(p_school->>'representative_phone',''),40),capacity,
  case when mode='automatic' then 'approved' else 'pending' end,left(coalesce(p_school->>'notes',''),2000),
  case when jsonb_typeof(p_school->'files')='array' then p_school->'files' else '[]'::jsonb end,auth.uid()
 ) returning * into g;
 for v in select value from jsonb_array_elements(p_teachers) loop
  if nullif(btrim(v->>'full_name'),'') is null then raise exception 'Every teacher needs a name'; end if;
  insert into public.gp_school_teachers(
   id,event_id,group_id,full_name,email,phone,designation,department,teacher_code,photo_path,files
  ) values(
   (v->>'id')::uuid,p_event,p_group,left(btrim(v->>'full_name'),120),left(coalesce(v->>'email',''),254),
   left(coalesce(v->>'phone',''),40),left(coalesce(v->>'designation',''),100),left(coalesce(v->>'department',''),100),
   left(coalesce(v->>'teacher_code',''),80),nullif(v->>'photo_path',''),
   case when jsonb_typeof(v->'files')='array' then v->'files' else '[]'::jsonb end
  );
 end loop;
 insert into public.gp_admin_audit(actor_id,event_id,entity,action,record_id,summary)
 values(auth.uid(),p_event,'school_group','created',p_group::text,
  jsonb_build_object('school_name',g.school_name,'entries',capacity,'status',g.status));
 return jsonb_build_object(
  'id',g.id,'school_name',g.school_name,'group_token',g.group_token,'status',g.status,
  'entry_capacity',g.entry_capacity,'entry_count',g.entry_capacity
 );
end;
$$;

create or replace function public.gp_school_group_status(p_event uuid,p_group uuid,p_status text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g public.gp_school_groups;e public.gp_events;num integer;
begin
 if auth.uid() is null or not public.gp_team_permission(p_event,'registrations') then
  raise exception 'Not authorised' using errcode='42501';
 end if;
 if p_status not in('approved','rejected') then raise exception 'Invalid school group status'; end if;
 select * into e from public.gp_events where id=p_event for update;
 select * into g from public.gp_school_groups where event_id=p_event and id=p_group for update;
 if not found then raise exception 'School group unavailable' using errcode='P0002'; end if;
 if p_status='approved' and e.max_attendees is not null then
  num:=g.entry_capacity;
  if (select count(*) from public.gp_passes where event_id=p_event)
   +(select count(*) from public.gp_registrations where event_id=p_event and status='approved' and payment_status='pending')
   +(select coalesce(sum(entry_capacity),0) from public.gp_school_groups
      where event_id=p_event and status='approved' and id<>p_group)+num>e.max_attendees
  then raise exception 'Not enough event capacity to approve this school group'; end if;
 end if;
 update public.gp_school_groups set status=p_status,updated_at=now() where id=p_group;
 insert into public.gp_admin_audit(actor_id,event_id,entity,action,record_id,summary)
 values(auth.uid(),p_event,'school_group',p_status,p_group::text,jsonb_build_object('school_name',g.school_name));
 return jsonb_build_object('id',p_group,'status',p_status);
end;
$$;

create or replace function public.gp_school_gate_group(p_code text,p_token text) returns json
language plpgsql stable security definer set search_path='' as $$
declare g public.gp_school_groups;legacy_count integer:=0;group_count integer:=0;total_checked integer:=0;
 gs public.gp_school_group_scans;
begin
 select x.* into g from public.gp_events e join public.gp_school_groups x on x.event_id=e.id
  where e.gate_code=public.gp_norm_code(p_code) and x.group_token=p_token limit 1;
 if not found then return null; end if;
 if g.status<>'approved' then
  return json_build_object('status','school_group_blocked','school_name',g.school_name,'approval_status',g.status);
 end if;
 select count(*) into legacy_count from public.gp_school_scans where event_id=g.event_id and group_id=g.id;
 select * into gs from public.gp_school_group_scans where event_id=g.event_id and group_id=g.id;
 if found then group_count:=coalesce(gs.admitted_count,0); end if;
 total_checked:=least(g.entry_capacity,legacy_count+group_count);
 return json_build_object(
  'status','school_group','group_id',g.id,'school_name',g.school_name,
  'capacity',g.entry_capacity,'total',g.entry_capacity,'checked_in',total_checked,
  'remaining',greatest(g.entry_capacity-total_checked,0),'already_admitted',total_checked>=g.entry_capacity,
  'admitted_at',coalesce(gs.scanned_at,(select max(x.scanned_at) from public.gp_school_scans x where x.group_id=g.id)),
  'gate',coalesce(gs.gate,(select x.gate from public.gp_school_scans x where x.group_id=g.id order by x.scanned_at desc limit 1))
 );
end;
$$;

create or replace function public.gp_school_gate_admit_group(
 p_code text,p_token text,p_gate text default 'Gate',p_device text default ''
) returns json
language plpgsql volatile security definer set search_path='' as $$
declare eid uuid;gid uuid;school text;capacity integer;legacy_count integer;remaining integer;
 gs public.gp_school_group_scans;last_at timestamptz;last_gate text;
 gate_name text:=left(coalesce(nullif(btrim(p_gate),''),'Gate'),40);
 device_name text:=left(coalesce(p_device,''),40);
begin
 select e.id,g.id,g.school_name,g.entry_capacity into eid,gid,school,capacity
 from public.gp_events e join public.gp_school_groups g on g.event_id=e.id
 where e.gate_code=public.gp_norm_code(p_code) and g.group_token=p_token and g.status='approved'
 for update of g;
 if eid is null then return json_build_object('status','bad_code'); end if;
 select * into gs from public.gp_school_group_scans where event_id=eid and group_id=gid;
 if found then
  return json_build_object('status','dup','name',school,'tier','School Group','entry_count',gs.admitted_count,
   'first_at',gs.scanned_at,'first_gate',gs.gate,'same_device',gs.device=device_name and device_name<>'',
   'repeats',1,'counts',public.gp_counts(eid));
 end if;
 select count(*),max(scanned_at) into legacy_count,last_at
 from public.gp_school_scans where event_id=eid and group_id=gid;
 select gate into last_gate from public.gp_school_scans
  where event_id=eid and group_id=gid order by scanned_at desc limit 1;
 remaining:=greatest(capacity-legacy_count,0);
 if remaining=0 then
  return json_build_object('status','dup','name',school,'tier','School Group','entry_count',0,
   'first_at',last_at,'first_gate',last_gate,'repeats',1,'counts',public.gp_counts(eid));
 end if;
 insert into public.gp_school_group_scans(event_id,group_id,admitted_count,gate,device)
 values(eid,gid,remaining,gate_name,device_name)
 on conflict(group_id) do nothing returning * into gs;
 if found then
  return json_build_object('status','ok','name',school,'tier','School Group','entry_count',remaining,
   'gate',gs.gate,'scanned_at',gs.scanned_at,'school_name',school,'counts',public.gp_counts(eid));
 end if;
 select * into gs from public.gp_school_group_scans where event_id=eid and group_id=gid;
 return json_build_object('status','dup','name',school,'tier','School Group','entry_count',gs.admitted_count,
  'first_at',gs.scanned_at,'first_gate',gs.gate,'same_device',gs.device=device_name and device_name<>'',
  'repeats',1,'counts',public.gp_counts(eid));
end;
$$;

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

create or replace function public.gp_gate_stats(p_code text) returns json
language sql stable security definer set search_path='' as $$
 select json_build_object('counts',public.gp_counts(e.id),'recent',coalesce((
  select json_agg(z order by z.scanned_at desc) from(
   select p.name,s.gate,s.is_first,s.scanned_at
    from public.gp_scans s join public.gp_passes p on p.id=s.pass_id where s.event_id=e.id
   union all
   select st.full_name as name,x.gate,true as is_first,x.scanned_at
    from public.gp_school_scans x join public.gp_school_students st on st.id=x.student_id where x.event_id=e.id
   union all
   select g.school_name as name,x.gate,true as is_first,x.scanned_at
    from public.gp_school_group_scans x join public.gp_school_groups g on g.id=x.group_id where x.event_id=e.id
   order by scanned_at desc limit 6
  ) z
 ),'[]'::json))
 from public.gp_events e where e.gate_code=public.gp_norm_code(p_code);
$$;

revoke all on function public.gp_school_student_add(uuid,uuid,jsonb) from public,anon,authenticated;
revoke all on function public.gp_school_gate_admit(text,uuid,text,text) from public,anon,authenticated;
revoke all on function public.gp_school_gate_group(text,text),
 public.gp_school_gate_admit_group(text,text,text,text) from public,anon,authenticated;
grant execute on function public.gp_school_gate_group(text,text),
 public.gp_school_gate_admit_group(text,text,text,text) to anon,authenticated;

commit;
