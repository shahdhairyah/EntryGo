-- Event-scoped public registration, venue admission, session controls, and analytics.
begin;
alter table public.gp_pass_types add column if not exists gate_allowed boolean not null default true;
alter table public.gp_registrations add column if not exists pass_type_id uuid;
alter table public.gp_registrations add constraint gp_registration_pass_type_fk foreign key(event_id,pass_type_id) references public.gp_pass_types(event_id,id) on delete restrict;
create index if not exists gp_registrations_type_idx on public.gp_registrations(event_id,pass_type_id,status);
create table if not exists public.gp_session_pass_types (
 session_id uuid not null references public.gp_sessions(id) on delete cascade,
 event_id uuid not null references public.gp_events(id) on delete cascade,
 pass_type_id uuid not null,
 primary key(session_id,pass_type_id),
 foreign key(event_id,pass_type_id) references public.gp_pass_types(event_id,id) on delete cascade
);
create or replace function public.gp_validate_session_type() returns trigger language plpgsql set search_path='' as $$
begin
 if not exists(select 1 from public.gp_sessions where id=new.session_id and event_id=new.event_id) then raise exception 'Session and pass type must belong to the same event'; end if;
 return new;
end $$;
create trigger gp_validate_session_type before insert or update on public.gp_session_pass_types for each row execute function public.gp_validate_session_type();
alter table public.gp_session_pass_types enable row level security;
revoke all on public.gp_session_pass_types from public,anon,authenticated;
grant select,insert,delete on public.gp_session_pass_types to authenticated;
create policy gp_spt_read on public.gp_session_pass_types for select to authenticated using(public.gp_team_permission(event_id,'read'));
create policy gp_spt_insert on public.gp_session_pass_types for insert to authenticated with check(public.gp_team_permission(event_id,'programme'));
create policy gp_spt_delete on public.gp_session_pass_types for delete to authenticated using(public.gp_team_permission(event_id,'programme'));
create table if not exists public.gp_session_admissions (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.gp_events(id) on delete cascade,
 session_id uuid not null references public.gp_sessions(id) on delete cascade,
 pass_id uuid not null references public.gp_passes(id) on delete cascade,
 scanned_at timestamptz not null default now(),
 gate text not null default 'Session',
 unique(session_id,pass_id)
);
create index if not exists gp_session_admissions_event on public.gp_session_admissions(event_id,session_id,scanned_at);
alter table public.gp_session_admissions enable row level security;
revoke all on public.gp_session_admissions from public,anon,authenticated;
grant select on public.gp_session_admissions to authenticated;
create policy gp_session_admissions_read on public.gp_session_admissions for select to authenticated using(public.gp_team_permission(event_id,'read'));

create or replace function public.gp_session_scan(p_code text,p_session uuid,p_token text,p_gate text default 'Session')
returns json language plpgsql security definer set search_path='' as $$
declare ev public.gp_events; sess public.gp_sessions; credential public.gp_passes; result public.gp_session_admissions;
begin
 select * into ev from public.gp_events where gate_code=public.gp_norm_code(p_code);
 if not found then return json_build_object('status','bad_code'); end if;
 if ev.lifecycle_mode<>'published' or (ev.ends_at is not null and ev.ends_at<=now()) then return json_build_object('status','event_closed'); end if;
 select * into sess from public.gp_sessions where id=p_session and event_id=ev.id;
 if not found then return json_build_object('status','unknown_session'); end if;
 select * into credential from public.gp_passes where token=p_token and event_id=ev.id and length(p_token)>=32;
 if not found then return json_build_object('status','unknown'); end if;
 if not exists(select 1 from public.gp_scans where pass_id=credential.id and is_first) then return json_build_object('status','event_checkin_required','name',credential.name,'tier',credential.tier); end if;
 if exists(select 1 from public.gp_pass_types where event_id=ev.id and name=credential.tier and not gate_allowed) then return json_build_object('status','access_denied','name',credential.name,'tier',credential.tier); end if;
 if exists(select 1 from public.gp_session_pass_types where session_id=sess.id) and not exists(
 select 1 from public.gp_session_pass_types a join public.gp_pass_types t on t.id=a.pass_type_id where a.session_id=sess.id and t.name=credential.tier
 ) then return json_build_object('status','access_denied','name',credential.name,'tier',credential.tier); end if;
 insert into public.gp_session_admissions(event_id,session_id,pass_id,gate) values(ev.id,sess.id,credential.id,left(coalesce(p_gate,'Session'),40))
 on conflict(session_id,pass_id) do nothing returning * into result;
 if found then return json_build_object('status','ok','name',credential.name,'tier',credential.tier,'scanned_at',result.scanned_at,'gate',result.gate); end if;
 select * into result from public.gp_session_admissions where session_id=sess.id and pass_id=credential.id;
 return json_build_object('status','dup','name',credential.name,'tier',credential.tier,'first_at',result.scanned_at,'first_gate',result.gate);
end $$;
revoke all on function public.gp_session_scan(text,uuid,text,text) from public,authenticated;
grant execute on function public.gp_session_scan(text,uuid,text,text) to anon,authenticated;

create or replace function public.gp_reg_submit_typed(p_event uuid,p_revision integer,p_name text,p_answers jsonb,p_receipt text,p_pass_type uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare chosen public.gp_pass_types; r jsonb; rid uuid;
begin
 if p_receipt is null or p_receipt !~ '^[0-9a-f]{48}$' then raise exception 'Invalid receipt'; end if;
 select * into chosen from public.gp_pass_types where id=p_pass_type and event_id=p_event and is_active for share;
 if not found then raise exception 'Pass type unavailable. Refresh the form.'; end if;
 if chosen.capacity is not null and (select count(*) from public.gp_passes where event_id=p_event and tier=chosen.name)+(select count(*) from public.gp_registrations where event_id=p_event and pass_type_id=chosen.id and status='approved' and payment_status='pending')>=chosen.capacity then raise exception 'Pass type is full'; end if;
 r:=public.gp_reg_submit(p_event,p_revision,p_name,p_answers,p_receipt);
 select id into rid from public.gp_registrations where event_id=p_event and receipt_hash=encode(extensions.digest(p_receipt,'sha256'),'hex') for update;
 if rid is null then raise exception 'Registration not found after submission'; end if;
 update public.gp_registrations set pass_type_id=chosen.id where id=rid and status='pending' and pass_type_id is null;
 if exists(select 1 from public.gp_registrations where id=rid and pass_type_id is distinct from chosen.id) then raise exception 'Application already uses a different pass type'; end if;
 return r;
end $$;
revoke all on function public.gp_reg_submit_typed(uuid,integer,text,jsonb,text,uuid) from public,authenticated;
grant execute on function public.gp_reg_submit_typed(uuid,integer,text,jsonb,text,uuid) to anon,authenticated;

-- Adapt established RPCs, retaining original auth and payment paths.
do $$
declare src text;
begin
 select pg_get_functiondef('public.gp_reg_form(uuid)'::regprocedure) into src;
 if position('''fields'',f.fields,''revision'',f.revision' in src)=0 then raise exception 'Registration form definition changed'; end if;
 execute replace(src,'''fields'',f.fields,''revision'',f.revision',
 '''fields'',f.fields,''revision'',f.revision,''pass_types'',(select coalesce(jsonb_agg(jsonb_build_object(''id'',t.id,''name'',t.name,''description'',t.description,''color'',t.color) order by t.sort_order,t.name),''[]''::jsonb) from public.gp_pass_types t where t.event_id=e.id and t.is_active and (t.capacity is null or (select count(*) from public.gp_passes p where p.event_id=e.id and p.tier=t.name)<t.capacity))');
 select pg_get_functiondef('public.gp_reg_review(uuid,uuid,text)'::regprocedure) into src;
 if position('''Standard'') returning id into new_pass' in src)=0 then raise exception 'Review definition changed'; end if;
 execute replace(src,'''Standard'') returning id into new_pass','coalesce((select t.name from public.gp_pass_types t where t.id=r.pass_type_id and t.event_id=p_event),''Standard'')) returning id into new_pass');
 select pg_get_functiondef('public.gp_payment_complete(uuid,integer,text)'::regprocedure) into src;
 if position('''Standard'') returning id into new_pass' in src)=0 then raise exception 'Payment definition changed'; end if;
 execute replace(src,'''Standard'') returning id into new_pass','coalesce((select t.name from public.gp_pass_types t where t.id=r.pass_type_id and t.event_id=eid),''Standard'')) returning id into new_pass');
 select pg_get_functiondef('public.gp_admit(uuid,uuid,text,text,text,text)'::regprocedure) into src;
 if position('  insert into public.gp_scans (event_id, pass_id, is_first, gate, device)' in src)=0 then raise exception 'Admission definition changed'; end if;
 execute replace(src,'  insert into public.gp_scans (event_id, pass_id, is_first, gate, device)',
 '  if exists(select 1 from public.gp_pass_types t where t.event_id=p_event and t.name=v_tier and not t.gate_allowed) then return json_build_object(''status'',''access_denied'',''name'',p_name,''tier'',v_tier); end if;'||chr(10)||'  insert into public.gp_scans (event_id, pass_id, is_first, gate, device)');
 select pg_get_functiondef('public.gp_pass(text)'::regprocedure) into src;
 if position('''tier'', coalesce(p.tier, ''Standard''),' in src)=0 then raise exception 'Wallet definition changed'; end if;
 execute replace(src,'''tier'', coalesce(p.tier, ''Standard''),','''tier'', coalesce(p.tier, ''Standard''), ''tier_color'',(select t.color from public.gp_pass_types t where t.event_id=p.event_id and t.name=p.tier), ''access_notes'',(select t.access_notes from public.gp_pass_types t where t.event_id=p.event_id and t.name=p.tier),');
end $$;
create or replace function public.gp_pass_type_analytics(p_event uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.gp_team_permission(p_event,'read') then raise exception 'Not authorised' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object(
 'id',t.id,'name',t.name,'color',t.color,'capacity',t.capacity,'is_active',t.is_active,
 'issued',(select count(*) from public.gp_passes p where p.event_id=p_event and p.tier=t.name),
 'admitted',(select count(*) from public.gp_scans s join public.gp_passes p on p.id=s.pass_id where s.event_id=p_event and s.is_first and p.tier=t.name),
 'applications',(select count(*) from public.gp_registrations r where r.event_id=p_event and r.pass_type_id=t.id),
 'reserved',(select count(*) from public.gp_registrations r where r.event_id=p_event and r.pass_type_id=t.id and r.status='approved' and r.payment_status='pending')
 ) order by t.sort_order,t.name),'[]'::jsonb) from public.gp_pass_types t where t.event_id=p_event);
end $$;
revoke all on function public.gp_pass_type_analytics(uuid) from public,anon;
grant execute on function public.gp_pass_type_analytics(uuid) to authenticated;
commit;