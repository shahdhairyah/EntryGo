begin;
alter table public.gp_events add column if not exists school_approval_mode text not null default 'manual' check(school_approval_mode in('manual','automatic'));

create table if not exists public.gp_school_groups(
 id uuid primary key,event_id uuid not null references public.gp_events(id) on delete cascade,
 group_token text not null unique default public.gp_new_token(),
 school_name text not null check(char_length(btrim(school_name)) between 1 and 180),
 school_email text not null default '',school_phone text not null default '',school_address text not null default '',
 city text not null default '',district text not null default '',representative_name text not null default '',
 representative_email text not null default '',representative_phone text not null default '',
 entry_capacity integer not null check(entry_capacity between 1 and 2000),
 status text not null default 'pending' check(status in('pending','approved','rejected')),
 notes text not null default '',files jsonb not null default '[]'::jsonb check(jsonb_typeof(files)='array'),
 created_by uuid not null references auth.users(id),created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),unique(event_id,id)
);
create index if not exists gp_school_groups_event_idx on public.gp_school_groups(event_id,created_at desc);
create table if not exists public.gp_school_teachers(
 id uuid primary key,event_id uuid not null,group_id uuid not null,
 full_name text not null check(char_length(btrim(full_name)) between 1 and 120),
 email text not null default '',phone text not null default '',designation text not null default '',
 department text not null default '',teacher_code text not null default '',photo_path text,
 files jsonb not null default '[]'::jsonb check(jsonb_typeof(files)='array'),created_at timestamptz not null default now(),
 foreign key(event_id,group_id) references public.gp_school_groups(event_id,id) on delete cascade,unique(event_id,id)
);
create index if not exists gp_school_teachers_group_idx on public.gp_school_teachers(event_id,group_id);
create table if not exists public.gp_school_students(
 id uuid primary key,event_id uuid not null,group_id uuid not null,
 full_name text not null check(char_length(btrim(full_name)) between 1 and 120),
 email text not null default '',phone text not null default '',class_name text not null default '',
 student_number text not null default '',photo_path text,files jsonb not null default '[]'::jsonb check(jsonb_typeof(files)='array'),
 created_at timestamptz not null default now(),
 foreign key(event_id,group_id) references public.gp_school_groups(event_id,id) on delete cascade,unique(event_id,id)
);
create index if not exists gp_school_students_group_idx on public.gp_school_students(event_id,group_id,full_name);
create unique index if not exists gp_school_student_number_unique on public.gp_school_students(event_id,group_id,student_number) where student_number<>'';
create table if not exists public.gp_school_scans(
 id bigint generated always as identity primary key,event_id uuid not null,group_id uuid not null,student_id uuid not null unique,
 gate text not null default 'Gate',device text not null default '',scanned_at timestamptz not null default now(),
 foreign key(event_id,group_id) references public.gp_school_groups(event_id,id) on delete cascade,
 foreign key(event_id,student_id) references public.gp_school_students(event_id,id) on delete cascade
);
create index if not exists gp_school_scans_event_idx on public.gp_school_scans(event_id,scanned_at desc);
create index if not exists gp_school_scans_group_idx on public.gp_school_scans(group_id,scanned_at desc);

alter table public.gp_school_groups enable row level security;
alter table public.gp_school_teachers enable row level security;
alter table public.gp_school_students enable row level security;
alter table public.gp_school_scans enable row level security;
revoke all on public.gp_school_groups,public.gp_school_teachers,public.gp_school_students,public.gp_school_scans from public,anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('entrygo-school-records','entrygo-school-records',false,6291456,array['image/jpeg','image/png','image/webp','application/pdf']::text[])
on conflict(id) do update set name=excluded.name,public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists entrygo_school_records_select on storage.objects;
create policy entrygo_school_records_select on storage.objects for select to authenticated using(
 bucket_id='entrygo-school-records' and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 and public.gp_team_permission(((storage.foldername(name))[1])::uuid,'registrations'));
drop policy if exists entrygo_school_records_insert on storage.objects;
create policy entrygo_school_records_insert on storage.objects for insert to authenticated with check(
 bucket_id='entrygo-school-records' and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 and public.gp_team_permission(((storage.foldername(name))[1])::uuid,'registrations'));
drop policy if exists entrygo_school_records_delete on storage.objects;
create policy entrygo_school_records_delete on storage.objects for delete to authenticated using(
 bucket_id='entrygo-school-records' and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 and public.gp_team_permission(((storage.foldername(name))[1])::uuid,'registrations'));

create or replace function public.gp_school_group_list(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare e public.gp_events;
begin
 if auth.uid() is null or not public.gp_team_permission(p_event,'registrations') then raise exception 'Not authorised' using errcode='42501'; end if;
 select * into e from public.gp_events where id=p_event;
 if not found then raise exception 'Event unavailable'; end if;
 return jsonb_build_object('approval_mode',e.school_approval_mode,
  'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'school_name',g.school_name,'school_email',g.school_email,'school_phone',g.school_phone,'city',g.city,'district',g.district,'entry_capacity',g.entry_capacity,'status',g.status,'created_at',g.created_at,
   'student_count',(select count(*) from public.gp_school_students s where s.group_id=g.id),
   'teacher_count',(select count(*) from public.gp_school_teachers t where t.group_id=g.id),
   'checked_in_count',(select count(*) from public.gp_school_scans x where x.group_id=g.id)) order by g.created_at desc)
   from public.gp_school_groups g where g.event_id=p_event),'[]'::json),
  'totals',jsonb_build_object('schools',(select count(*) from public.gp_school_groups where event_id=p_event),
   'teachers',(select count(*) from public.gp_school_teachers where event_id=p_event),
   'students',(select count(*) from public.gp_school_students where event_id=p_event),
   'checked_in',(select count(*) from public.gp_school_scans where event_id=p_event),
   'pending',(select count(*) from public.gp_school_groups where event_id=p_event and status='pending')));
end;$$;

create or replace function public.gp_school_group_detail(p_event uuid,p_group uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare g public.gp_school_groups;
begin
 if auth.uid() is null or not public.gp_team_permission(p_event,'registrations') then raise exception 'Not authorised' using errcode='42501'; end if;
 select * into g from public.gp_school_groups where event_id=p_event and id=p_group;
 if not found then raise exception 'School record unavailable' using errcode='P0002'; end if;
 return jsonb_build_object('group',to_jsonb(g),
  'teachers',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.gp_school_teachers t where t.event_id=p_event and t.group_id=p_group),'[]'::jsonb),
  'students',coalesce((select jsonb_agg(to_jsonb(s)||jsonb_build_object('checked_in_at',x.scanned_at,'gate',x.gate) order by s.full_name)
   from public.gp_school_students s left join public.gp_school_scans x on x.student_id=s.id where s.event_id=p_event and s.group_id=p_group),'[]'::jsonb));
end;$$;

create or replace function public.gp_school_settings_set(p_event uuid,p_mode text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.gp_team_permission(p_event,'registrations') then raise exception 'Not authorised' using errcode='42501'; end if;
 if p_mode not in('manual','automatic') then raise exception 'Choose manual or automatic approval'; end if;
 update public.gp_events set school_approval_mode=p_mode where id=p_event;
 if not found then raise exception 'Event unavailable'; end if;
 insert into public.gp_admin_audit(actor_id,event_id,entity,action,summary) values(auth.uid(),p_event,'school_registration','approval_mode_changed',jsonb_build_object('mode',p_mode));
 return jsonb_build_object('approval_mode',p_mode);
end;$$;

create or replace function public.gp_school_group_create(p_event uuid,p_group uuid,p_school jsonb,p_teachers jsonb,p_students jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare e public.gp_events;g public.gp_school_groups;v jsonb;mode text;capacity integer;student_count integer;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 select * into e from public.gp_events where id=p_event and public.gp_team_permission(p_event,'registrations') for update;
 if not found then raise exception 'Not authorised' using errcode='42501'; end if;
 if p_group is null or jsonb_typeof(p_school)<>'object' or jsonb_typeof(p_teachers)<>'array' or jsonb_typeof(p_students)<>'array' then raise exception 'Invalid school payload'; end if;
 capacity:=nullif(p_school->>'entry_capacity','')::integer;student_count:=jsonb_array_length(p_students);mode:=coalesce(e.school_approval_mode,'manual');
 if nullif(btrim(p_school->>'school_name'),'') is null then raise exception 'Enter the school name'; end if;
 if capacity not between 1 and 2000 then raise exception 'Group capacity must be between 1 and 2,000'; end if;
 if student_count<1 or student_count>capacity then raise exception 'Student records must be between 1 and the group capacity'; end if;
 if jsonb_array_length(p_teachers)>50 then raise exception 'A school group can have up to 50 teachers'; end if;
 if mode='automatic' and e.max_attendees is not null and
  (select count(*) from public.gp_passes where event_id=p_event)
  +(select count(*) from public.gp_registrations where event_id=p_event and status='approved' and payment_status='pending')
  +(select count(*) from public.gp_school_students s join public.gp_school_groups x on x.id=s.group_id where s.event_id=p_event and x.status='approved')+student_count>e.max_attendees
 then raise exception 'Not enough event capacity for this school group'; end if;
 insert into public.gp_school_groups(id,event_id,school_name,school_email,school_phone,school_address,city,district,representative_name,representative_email,representative_phone,entry_capacity,status,notes,files,created_by)
 values(p_group,p_event,left(btrim(p_school->>'school_name'),180),left(coalesce(p_school->>'school_email',''),254),left(coalesce(p_school->>'school_phone',''),40),left(coalesce(p_school->>'school_address',''),500),
  left(coalesce(p_school->>'city',''),100),left(coalesce(p_school->>'district',''),100),left(coalesce(p_school->>'representative_name',''),120),
  left(coalesce(p_school->>'representative_email',''),254),left(coalesce(p_school->>'representative_phone',''),40),capacity,
  case when mode='automatic' then 'approved' else 'pending' end,left(coalesce(p_school->>'notes',''),2000),
  case when jsonb_typeof(p_school->'files')='array' then p_school->'files' else '[]'::jsonb end,auth.uid()) returning * into g;
 for v in select value from jsonb_array_elements(p_teachers) loop
  if nullif(btrim(v->>'full_name'),'') is null then raise exception 'Every teacher needs a name'; end if;
  insert into public.gp_school_teachers(id,event_id,group_id,full_name,email,phone,designation,department,teacher_code,photo_path,files)
  values((v->>'id')::uuid,p_event,p_group,left(btrim(v->>'full_name'),120),left(coalesce(v->>'email',''),254),left(coalesce(v->>'phone',''),40),
   left(coalesce(v->>'designation',''),100),left(coalesce(v->>'department',''),100),left(coalesce(v->>'teacher_code',''),80),nullif(v->>'photo_path',''),
   case when jsonb_typeof(v->'files')='array' then v->'files' else '[]'::jsonb end);
 end loop;
 for v in select value from jsonb_array_elements(p_students) loop
  if nullif(btrim(v->>'full_name'),'') is null then raise exception 'Every student needs a full name'; end if;
  insert into public.gp_school_students(id,event_id,group_id,full_name,email,phone,class_name,student_number,photo_path,files)
  values((v->>'id')::uuid,p_event,p_group,left(btrim(v->>'full_name'),120),left(coalesce(v->>'email',''),254),left(coalesce(v->>'phone',''),40),
   left(coalesce(v->>'class_name',''),80),left(coalesce(v->>'student_number',''),80),nullif(v->>'photo_path',''),
   case when jsonb_typeof(v->'files')='array' then v->'files' else '[]'::jsonb end);
 end loop;
 insert into public.gp_admin_audit(actor_id,event_id,entity,action,record_id,summary) values(auth.uid(),p_event,'school_group','created',p_group::text,jsonb_build_object('school_name',g.school_name,'students',student_count,'capacity',capacity,'status',g.status));
 return jsonb_build_object('id',g.id,'school_name',g.school_name,'group_token',g.group_token,'status',g.status,'entry_capacity',g.entry_capacity,'student_count',student_count);
end;$$;

create or replace function public.gp_school_group_status(p_event uuid,p_group uuid,p_status text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g public.gp_school_groups;e public.gp_events;num integer;
begin
 if auth.uid() is null or not public.gp_team_permission(p_event,'registrations') then raise exception 'Not authorised' using errcode='42501'; end if;
 if p_status not in('approved','rejected') then raise exception 'Invalid school group status'; end if;
 select * into e from public.gp_events where id=p_event for update;
 select * into g from public.gp_school_groups where event_id=p_event and id=p_group for update;
 if not found then raise exception 'School group unavailable' using errcode='P0002'; end if;
 if p_status='approved' and e.max_attendees is not null then
  select count(*) into num from public.gp_school_students where group_id=p_group;
  if (select count(*) from public.gp_passes where event_id=p_event)
   +(select count(*) from public.gp_registrations where event_id=p_event and status='approved' and payment_status='pending')
   +(select count(*) from public.gp_school_students s join public.gp_school_groups x on x.id=s.group_id where s.event_id=p_event and x.status='approved' and x.id<>p_group)+num>e.max_attendees
  then raise exception 'Not enough event capacity to approve this school group'; end if;
 end if;
 update public.gp_school_groups set status=p_status,updated_at=now() where id=p_group;
 insert into public.gp_admin_audit(actor_id,event_id,entity,action,record_id,summary) values(auth.uid(),p_event,'school_group',p_status,p_group::text,jsonb_build_object('school_name',g.school_name));
 return jsonb_build_object('id',p_group,'status',p_status);
end;$$;

create or replace function public.gp_school_student_add(p_event uuid,p_group uuid,p_student jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare g public.gp_school_groups;s public.gp_school_students;n integer;mx integer;
begin
 if auth.uid() is null or not public.gp_team_permission(p_event,'registrations') then raise exception 'Not authorised' using errcode='42501'; end if;
 select * into g from public.gp_school_groups where event_id=p_event and id=p_group for update;
 if not found or g.status='rejected' then raise exception 'School group unavailable'; end if;
 select count(*) into n from public.gp_school_students where group_id=p_group;
 if n>=g.entry_capacity then raise exception 'School group capacity reached'; end if;
 if g.status='approved' then
  select max_attendees into mx from public.gp_events where id=p_event;
  if mx is not null and (select count(*) from public.gp_passes where event_id=p_event)
   +(select count(*) from public.gp_registrations where event_id=p_event and status='approved' and payment_status='pending')
   +(select count(*) from public.gp_school_students st join public.gp_school_groups gr on gr.id=st.group_id where st.event_id=p_event and gr.status='approved')>=mx
  then raise exception 'Event capacity reached'; end if;
 end if;
 if nullif(btrim(p_student->>'full_name'),'') is null then raise exception 'Enter student name'; end if;
 insert into public.gp_school_students(id,event_id,group_id,full_name,email,phone,class_name,student_number,photo_path,files)
 values((p_student->>'id')::uuid,p_event,p_group,left(btrim(p_student->>'full_name'),120),left(coalesce(p_student->>'email',''),254),left(coalesce(p_student->>'phone',''),40),
  left(coalesce(p_student->>'class_name',''),80),left(coalesce(p_student->>'student_number',''),80),nullif(p_student->>'photo_path',''),
  case when jsonb_typeof(p_student->'files')='array' then p_student->'files' else '[]'::jsonb end) returning * into s;
 update public.gp_school_groups set updated_at=now() where id=p_group;
 return jsonb_build_object('id',s.id,'full_name',s.full_name);
end;$$;

create or replace function public.gp_school_teacher_add(p_event uuid,p_group uuid,p_teacher jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare t public.gp_school_teachers;n integer;
begin
 if auth.uid() is null or not public.gp_team_permission(p_event,'registrations') then raise exception 'Not authorised' using errcode='42501'; end if;
 if not exists(select 1 from public.gp_school_groups where event_id=p_event and id=p_group and status<>'rejected') then raise exception 'School group unavailable'; end if;
 select count(*) into n from public.gp_school_teachers where group_id=p_group;
 if n>=50 then raise exception 'School group teacher limit reached'; end if;
 if nullif(btrim(p_teacher->>'full_name'),'') is null then raise exception 'Enter teacher name'; end if;
 insert into public.gp_school_teachers(id,event_id,group_id,full_name,email,phone,designation,department,teacher_code,photo_path,files)
 values((p_teacher->>'id')::uuid,p_event,p_group,left(btrim(p_teacher->>'full_name'),120),left(coalesce(p_teacher->>'email',''),254),left(coalesce(p_teacher->>'phone',''),40),
  left(coalesce(p_teacher->>'designation',''),100),left(coalesce(p_teacher->>'department',''),100),left(coalesce(p_teacher->>'teacher_code',''),80),nullif(p_teacher->>'photo_path',''),
  case when jsonb_typeof(p_teacher->'files')='array' then p_teacher->'files' else '[]'::jsonb end) returning * into t;
 return jsonb_build_object('id',t.id,'full_name',t.full_name);
end;$$;

create or replace function public.gp_school_gate_group(p_code text,p_token text) returns json
language plpgsql stable security definer set search_path='' as $$
declare g public.gp_school_groups;
begin
 select x.* into g from public.gp_events e join public.gp_school_groups x on x.event_id=e.id where e.gate_code=public.gp_norm_code(p_code) and x.group_token=p_token limit 1;
 if not found then return null; end if;
 if g.status<>'approved' then return json_build_object('status','school_group_blocked','school_name',g.school_name,'approval_status',g.status); end if;
 return json_build_object('status','school_group','group_id',g.id,'school_name',g.school_name,'capacity',g.entry_capacity,
  'total',(select count(*) from public.gp_school_students where group_id=g.id),'checked_in',(select count(*) from public.gp_school_scans where group_id=g.id),
  'students',coalesce((select json_agg(json_build_object('id',s.id,'name',s.full_name,'class_name',s.class_name,'student_number',s.student_number,'checked_in_at',x.scanned_at,'gate',x.gate) order by s.full_name)
   from public.gp_school_students s left join public.gp_school_scans x on x.student_id=s.id where s.group_id=g.id),'[]'::json));
end;$$;

create or replace function public.gp_school_gate_admit(p_code text,p_student uuid,p_gate text default 'Gate',p_device text default '') returns json
language plpgsql volatile security definer set search_path='' as $$
declare eid uuid;gid uuid;school text;s public.gp_school_students;x public.gp_school_scans;gate_name text:=left(coalesce(nullif(btrim(p_gate),''),'Gate'),40);device_name text:=left(coalesce(p_device,''),40);
begin
 select e.id,g.id,g.school_name into eid,gid,school from public.gp_events e join public.gp_school_groups g on g.event_id=e.id
 where e.gate_code=public.gp_norm_code(p_code) and g.status='approved'
 and exists(select 1 from public.gp_school_students q where q.event_id=e.id and q.group_id=g.id and q.id=p_student) for update of g;
 if eid is null then return json_build_object('status','bad_code'); end if;
 select * into s from public.gp_school_students where event_id=eid and group_id=gid and id=p_student;
 insert into public.gp_school_scans(event_id,group_id,student_id,gate,device) values(eid,gid,p_student,gate_name,device_name)
 on conflict(student_id) do nothing returning * into x;
 if found then return json_build_object('status','ok','name',s.full_name,'tier','School Student','gate',x.gate,'scanned_at',x.scanned_at,'school_name',school,
  'counts',public.gp_counts(eid)); end if;
 select * into x from public.gp_school_scans where student_id=p_student;
 return json_build_object('status','dup','name',s.full_name,'tier','School Student','first_at',x.scanned_at,'first_gate',x.gate,'same_device',x.device=device_name and device_name<>'','repeats',1,'school_name',school,'counts',public.gp_counts(eid));
end;$$;

create or replace function public.gp_counts(p_event uuid) returns json
language sql stable security definer set search_path='' as $$
 select json_build_object('total',(select count(*) from public.gp_passes where event_id=p_event)
 +(select count(*) from public.gp_school_students s join public.gp_school_groups g on g.id=s.group_id where s.event_id=p_event and g.status='approved'),
 'checked',(select count(*) from public.gp_scans where event_id=p_event and is_first)+(select count(*) from public.gp_school_scans where event_id=p_event),
 'bounced',(select count(*) from public.gp_scans where event_id=p_event and not is_first));
$$;
create or replace function public.gp_gate_stats(p_code text) returns json
language sql stable security definer set search_path='' as $$
 select json_build_object('counts',public.gp_counts(e.id),'recent',coalesce((select json_agg(z order by z.scanned_at desc) from(
  select p.name,s.gate,s.is_first,s.scanned_at from public.gp_scans s join public.gp_passes p on p.id=s.pass_id where s.event_id=e.id
  union all select st.full_name as name,x.gate,true as is_first,x.scanned_at from public.gp_school_scans x join public.gp_school_students st on st.id=x.student_id where x.event_id=e.id
  order by scanned_at desc limit 6) z),'[]'::json))
 from public.gp_events e where e.gate_code=public.gp_norm_code(p_code);
$$;

revoke all on function public.gp_school_group_list(uuid),public.gp_school_group_detail(uuid,uuid),public.gp_school_settings_set(uuid,text),
 public.gp_school_group_create(uuid,uuid,jsonb,jsonb,jsonb),public.gp_school_group_status(uuid,uuid,text),public.gp_school_student_add(uuid,uuid,jsonb),public.gp_school_teacher_add(uuid,uuid,jsonb)
 from public,anon,authenticated;
grant execute on function public.gp_school_group_list(uuid),public.gp_school_group_detail(uuid,uuid),public.gp_school_settings_set(uuid,text),
 public.gp_school_group_create(uuid,uuid,jsonb,jsonb,jsonb),public.gp_school_group_status(uuid,uuid,text),public.gp_school_student_add(uuid,uuid,jsonb),public.gp_school_teacher_add(uuid,uuid,jsonb)
 to authenticated;
revoke all on function public.gp_school_gate_group(text,text),public.gp_school_gate_admit(text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.gp_school_gate_group(text,text),public.gp_school_gate_admit(text,uuid,text,text) to anon,authenticated;
commit;