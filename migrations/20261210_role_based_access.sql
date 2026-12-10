-- Apply AFTER 20261210_multi_organiser.sql. Coordinate application deployment with this migration.
-- Existing members and pending invitations retain co-organiser access.
begin;
alter table public.gp_event_members add column if not exists role text not null default 'co-organiser';
alter table public.gp_event_invites add column if not exists role text not null default 'co-organiser';
alter table public.gp_event_members drop constraint if exists gp_event_members_role_valid;
alter table public.gp_event_members add constraint gp_event_members_role_valid check(role in ('co-organiser','registration-manager','programme-manager','gate-operator','viewer'));
alter table public.gp_event_invites drop constraint if exists gp_event_invites_role_valid;
alter table public.gp_event_invites add constraint gp_event_invites_role_valid check(role in ('co-organiser','registration-manager','programme-manager','gate-operator','viewer'));

create or replace function public.gp_team_role(p_event uuid)
returns text language sql stable security definer set search_path='' as $$
 select case when e.owner_id=auth.uid() then 'owner' else m.role end
 from public.gp_events e left join public.gp_event_members m on m.event_id=e.id and m.user_id=auth.uid()
 where e.id=p_event and auth.uid() is not null;
$$;
create or replace function public.gp_team_permission(p_event uuid,p_permission text)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(case public.gp_team_role(p_event)
 when 'owner' then p_permission in ('read','settings','registrations','passes','programme','gate','team')
 when 'co-organiser' then p_permission in ('read','settings','registrations','passes','programme','gate','team')
 when 'registration-manager' then p_permission in ('read','registrations','passes')
 when 'programme-manager' then p_permission in ('read','programme')
 when 'gate-operator' then p_permission in ('read','gate')
 when 'viewer' then p_permission='read'
 else false end,false);
$$;
create or replace function public.gp_team_can_manage(p_event uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select public.gp_team_permission(p_event,'settings');
$$;
revoke all on function public.gp_team_role(uuid),public.gp_team_permission(uuid,text),public.gp_team_can_manage(uuid) from public,anon,authenticated;
grant execute on function public.gp_team_role(uuid),public.gp_team_permission(uuid,text),public.gp_team_can_manage(uuid) to authenticated;

-- Never expose the shared bearer gate code via direct table SELECT, including wildcard reads.
revoke select on public.gp_events from public,anon,authenticated;
revoke select(gate_code) on public.gp_events from public,anon,authenticated;
revoke insert,update on public.gp_events from public,anon,authenticated;
revoke insert(owner_id,gate_code),update(owner_id,gate_code) on public.gp_events from public,anon,authenticated;
grant insert(name,club,starts_at,ends_at,venue,art,lifecycle_mode,event_template,max_attendees),update(name,club,starts_at,ends_at,venue,art,lifecycle_mode,event_template,max_attendees) on public.gp_events to authenticated;
grant select(id,owner_id,name,club,starts_at,ends_at,venue,art,created_at,lifecycle_mode,event_template,max_attendees,qr_active,qr_auto_hours) on public.gp_events to authenticated;
drop policy if exists gp_events_owner_select on public.gp_events;
create policy gp_events_owner_select on public.gp_events for select to authenticated using(public.gp_team_permission(id,'read'));
drop policy if exists gp_events_owner_update on public.gp_events;
create policy gp_events_owner_update on public.gp_events for update to authenticated using(public.gp_team_permission(id,'settings')) with check(public.gp_team_permission(id,'settings'));
drop policy if exists gp_passes_owner_all on public.gp_passes;
create policy gp_passes_owner_all on public.gp_passes for all to authenticated using(public.gp_team_permission(event_id,'passes')) with check(public.gp_team_permission(event_id,'passes'));
drop policy if exists gp_scans_owner_select on public.gp_scans;
create policy gp_scans_owner_select on public.gp_scans for select to authenticated using(public.gp_team_permission(event_id,'passes'));
drop policy if exists gp_sessions_owner on public.gp_sessions;
create policy gp_sessions_owner on public.gp_sessions for all to authenticated using(public.gp_team_permission(event_id,'programme')) with check(public.gp_team_permission(event_id,'programme'));
drop policy if exists gp_registration_forms_owner on public.gp_registration_forms;
create policy gp_registration_forms_owner on public.gp_registration_forms for select to authenticated using(public.gp_team_permission(event_id,'registrations'));
drop policy if exists gp_registrations_owner on public.gp_registrations;
create policy gp_registrations_owner on public.gp_registrations for select to authenticated using(public.gp_team_permission(event_id,'registrations'));
drop policy if exists gp_registration_versions_owner on public.gp_registration_form_versions;
create policy gp_registration_versions_owner on public.gp_registration_form_versions for select to authenticated using(public.gp_team_permission(event_id,'registrations'));

create or replace function public.gp_team_my_roles()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(q.id::text,q.role),'{}'::jsonb) from (
 select e.id,'owner'::text role from public.gp_events e where e.owner_id=auth.uid()
 union all select m.event_id,m.role from public.gp_event_members m join public.gp_events e on e.id=m.event_id where m.user_id=auth.uid() and e.owner_id<>auth.uid()
 ) q;
$$;
create or replace function public.gp_team_context(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare ev public.gp_events; r text;
begin
 r:=public.gp_team_role(p_event);
 if r is null then raise exception 'Event unavailable' using errcode='42501'; end if;
 select * into ev from public.gp_events where id=p_event;
 if not found then raise exception 'Event unavailable' using errcode='42501'; end if;
 return jsonb_build_object('role',r,'name',ev.name,'club',ev.club,'venue',ev.venue,'starts_at',ev.starts_at,'ends_at',ev.ends_at,'lifecycle_mode',ev.lifecycle_mode,'counts',public.gp_counts(p_event),
 'gate_code',case when public.gp_team_permission(p_event,'gate') then ev.gate_code else null end);
end; $$;

-- Lightweight periodic permission check; no attendee counts.
create or replace function public.gp_team_access_state(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r text; code text;
begin
 r:=public.gp_team_role(p_event);
 if r is null then raise exception 'Event unavailable' using errcode='42501'; end if;
 if public.gp_team_permission(p_event,'gate') then select gate_code into code from public.gp_events where id=p_event; end if;
 return jsonb_build_object('role',r,'gate_code',code);
end; $$;
revoke all on function public.gp_team_access_state(uuid) from public,anon,authenticated;
grant execute on function public.gp_team_access_state(uuid) to authenticated;

-- Role management is owner-only; ownership is not an assignable member role.
create or replace function public.gp_team_set_role(p_event uuid,p_user uuid,p_role text)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare prior text;
begin
 if p_role is null or p_role not in ('co-organiser','registration-manager','programme-manager','gate-operator','viewer') then raise exception 'Invalid member role'; end if;
 perform 1 from public.gp_events where id=p_event and owner_id=auth.uid() for update;
 if not found then raise exception 'Only the owner can change roles' using errcode='42501'; end if;
 select role into prior from public.gp_event_members where event_id=p_event and user_id=p_user for update;
 if not found then raise exception 'Team member unavailable'; end if;
 update public.gp_event_members set role=p_role where event_id=p_event and user_id=p_user;
 if prior in ('co-organiser','gate-operator') and p_role not in ('co-organiser','gate-operator') then
   update public.gp_events set gate_code=public.gp_new_code() where id=p_event;
 end if;
 return true;
end; $$;
create or replace function public.gp_team_list(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare ev public.gp_events;
begin
  select * into ev from public.gp_events where id=p_event;
  if not found or not public.gp_team_can_manage(p_event) then raise exception 'Event unavailable' using errcode='42501'; end if;
  return jsonb_build_object('event_name',ev.name,'role',public.gp_team_role(p_event),
    'members',coalesce((select jsonb_agg(x order by x->>'role' desc,x->>'email') from (
      select jsonb_build_object('user_id',u.id,'email',u.email,'role','owner','joined_at',null) x from auth.users u where u.id=ev.owner_id
      union all select jsonb_build_object('user_id',u.id,'email',u.email,'role',m.role,'joined_at',m.joined_at) from public.gp_event_members m join auth.users u on u.id=m.user_id where m.event_id=p_event
    ) q),'[]'::jsonb),
    'invites',case when ev.owner_id=auth.uid() then coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'email',i.email,'role',i.role,'expires_at',i.expires_at,'created_at',i.created_at) order by i.created_at desc) from public.gp_event_invites i where i.event_id=p_event and i.status='pending' and i.expires_at>now()),'[]'::jsonb) else '[]'::jsonb end);
end; $$;
drop function if exists public.gp_team_invite(uuid,text);
create or replace function public.gp_team_invite(p_event uuid,p_email text,p_role text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare ev public.gp_events; addr text:=lower(btrim(p_email)); invitation public.gp_event_invites;
begin
  select * into ev from public.gp_events where id=p_event and owner_id=auth.uid() for update;
  if not found then raise exception 'Only the event owner can invite organisers' using errcode='42501'; end if;
  if p_role is null or p_role not in ('co-organiser','registration-manager','programme-manager','gate-operator','viewer') then raise exception 'Invalid member role'; end if;
  if addr is null or length(addr)>254 or addr !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Enter a valid email address'; end if;
  if exists(select 1 from auth.users u where u.id=ev.owner_id and lower(u.email)=addr) or exists(select 1 from public.gp_event_members m join auth.users u on u.id=m.user_id where m.event_id=p_event and lower(u.email)=addr) then raise exception 'This account already belongs to the event team'; end if;
  if (select count(*) from public.gp_event_members where event_id=p_event)+(select count(*) from public.gp_event_invites where event_id=p_event and status='pending' and expires_at>now() and email<>addr)>=100 then raise exception 'Team limit reached (100 co-organisers and pending invitations combined)'; end if;
  insert into public.gp_event_invites(event_id,email,status,role) values(p_event,addr,'pending',p_role)
  on conflict(event_id,email) do update set role=excluded.role,status='pending',created_at=now(),expires_at=now()+interval '7 days',accepted_by=null
  returning * into invitation;
  return jsonb_build_object('id',invitation.id,'email',invitation.email,'role',invitation.role,'expires_at',invitation.expires_at);
end; $$;
create or replace function public.gp_team_inbox()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare addr text;
begin
  select lower(btrim(email)) into addr from auth.users where id=auth.uid() and email_confirmed_at is not null;
  if addr is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'event_id',e.id,'event_name',e.name,'owner_email',u.email,'role',i.role,'expires_at',i.expires_at) order by i.created_at desc)
    from public.gp_event_invites i join public.gp_events e on e.id=i.event_id join auth.users u on u.id=e.owner_id
    where i.email=addr and i.status='pending' and i.expires_at>now()),'[]'::jsonb);
end; $$;
create or replace function public.gp_team_respond(p_invite uuid,p_accept boolean)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare addr text; invitation public.gp_event_invites; ev public.gp_events; target uuid;
begin
  select lower(btrim(email)) into addr from auth.users where id=auth.uid() and email_confirmed_at is not null;
  if addr is null or p_accept is null then raise exception 'Verified account required' using errcode='42501'; end if;
  select event_id into target from public.gp_event_invites where id=p_invite and email=addr;
  if not found then raise exception 'Invitation unavailable' using errcode='42501'; end if;
  select * into ev from public.gp_events where id=target for update;
  if not found then raise exception 'Event unavailable'; end if;
  select * into invitation from public.gp_event_invites where id=p_invite and email=addr and event_id=target for update;
  if not found or invitation.status<>'pending' or invitation.expires_at<=now() then raise exception 'Invitation is no longer available'; end if;
  if p_accept then
    if ev.owner_id=auth.uid() then raise exception 'You already own this event'; end if;
    insert into public.gp_event_members(event_id,user_id,role) values(target,auth.uid(),invitation.role) on conflict do nothing;
    update public.gp_event_invites set status='accepted',accepted_by=auth.uid() where id=p_invite;
  else
    update public.gp_event_invites set status='declined' where id=p_invite;
  end if;
  return jsonb_build_object('event_id',target,'role',invitation.role,'status',case when p_accept then 'accepted' else 'declined' end);
end; $$;
create or replace function public.gp_capacity_guard()
returns trigger language plpgsql volatile security definer set search_path=''
as $$
declare v_limit integer; v_count bigint;
begin
  if tg_op='UPDATE' then
    if new.event_id=old.event_id then return new; end if;
    raise exception 'Moving a pass to another event is not supported' using errcode='23514';
  end if;
  update public.gp_events e set max_attendees=e.max_attendees
    where e.id=new.event_id and (auth.uid() is null or public.gp_team_permission(e.id,'passes'))
    returning e.max_attendees into v_limit;
  if not found then raise exception 'Event unavailable' using errcode='42501'; end if;
  if v_limit is not null then
    select count(*) into v_count from public.gp_passes where event_id=new.event_id;
    if v_count>=v_limit then raise exception 'Event capacity reached. No more passes can be issued.' using errcode='23514'; end if;
  end if;
  return new;
end;
$$;
create or replace function public.gp_session_schedule_guard()
returns trigger language plpgsql volatile security definer set search_path=''
as $$
declare v_start timestamptz; v_end timestamptz;
begin
  if tg_op='UPDATE' then
    if new.event_id<>old.event_id then raise exception 'Moving a session to another event is not supported' using errcode='23514'; end if;
  end if;
  update public.gp_events e set max_attendees=e.max_attendees
    where e.id=new.event_id and (auth.uid() is null or public.gp_team_permission(e.id,'programme'))
    returning e.starts_at,e.ends_at into v_start,v_end;
  if not found then raise exception 'Event unavailable' using errcode='42501'; end if;
  if new.starts_at<v_start or new.ends_at<=new.starts_at or (v_end is not null and new.ends_at>v_end) then
    raise exception 'Session must be within the event schedule' using errcode='23514';
  end if;
  return new;
end;
$$;
create or replace function public.gp_reg_configure(p_event uuid,p_open boolean,p_fields jsonb,p_revision integer)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare ev public.gp_events; old_form public.gp_registration_forms; new_fields jsonb; saved public.gp_registration_forms; f jsonb; k text; t text;
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
  select * into ev from public.gp_events where id=p_event and public.gp_team_permission(p_event,'registrations') for update;
  if not found or not public.gp_team_permission(p_event,'registrations') then raise exception 'Event unavailable' using errcode='42501'; end if;
  if p_open is null or p_revision is null then raise exception 'Invalid settings'; end if;
  new_fields:=public.gp_reg_validate_fields(p_fields);
  select * into old_form from public.gp_registration_forms where event_id=p_event;
  if coalesce(old_form.revision,0)<>p_revision then raise exception 'Form changed in another window. Refresh before saving.'; end if;
  if old_form.fields is distinct from new_fields then
    -- Release derived reservations only for rules explicitly disabled or removed.
    delete from public.gp_registration_unique u where u.event_id=p_event
      and not exists(select 1 from jsonb_array_elements(new_fields) as nf(field)
        where nf.field->>'key'=u.field_key and (nf.field->>'unique')::boolean);
    for f in select value from jsonb_array_elements(new_fields) loop
      if not (f->>'unique')::boolean then continue; end if;
      k:=f->>'key'; t:=f->>'type';
      if exists(select 1 from jsonb_array_elements(coalesce(old_form.fields,'[]'::jsonb)) as ofield(field)
        where ofield.field->>'key'=k and ofield.field->>'type'=t and (ofield.field->>'unique')::boolean) then continue; end if;
      begin
        delete from public.gp_registration_unique where event_id=p_event and field_key=k;
        insert into public.gp_registration_unique(event_id,field_key,normalized,registration_id)
        select p_event,k,public.gp_reg_historical_normalized(r.answers->>k,t),r.id
        from public.gp_registrations r
        where r.event_id=p_event and btrim(coalesce(r.answers->>k,''))<>'';
      exception
        when unique_violation then
          raise exception 'Cannot enable uniqueness for "%": existing applications contain duplicate values. Keep it non-unique or add a new field.',f->>'label' using errcode='23505';
        when invalid_parameter_value then
          raise exception 'Cannot apply this unique field type to "%": historical answers are incompatible. Keep the field non-unique or add a new field.',f->>'label' using errcode='22023';
      end;
    end loop;
  end if;
  insert into public.gp_registration_forms(event_id,is_open,fields,revision)
  values(p_event,p_open,new_fields,1)
  on conflict(event_id) do update set is_open=excluded.is_open,fields=excluded.fields,revision=gp_registration_forms.revision+1,updated_at=now()
  returning * into saved;
  insert into public.gp_registration_form_versions(event_id,revision,fields)
  values(p_event,saved.revision,saved.fields);
  return to_jsonb(saved);
end; $$;
create or replace function public.gp_reg_review(p_event uuid,p_registration uuid,p_decision text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare ev public.gp_events; r public.gp_registrations; new_pass uuid;
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approved','rejected') then raise exception 'Invalid decision'; end if;
  select * into ev from public.gp_events where id=p_event and public.gp_team_permission(p_event,'registrations') for update;
  if not found or not public.gp_team_permission(p_event,'registrations') then raise exception 'Event unavailable' using errcode='42501'; end if;
  select * into r from public.gp_registrations where id=p_registration and event_id=p_event for update;
  if not found then raise exception 'Registration unavailable'; end if;
  if r.status=p_decision then return jsonb_build_object('status',r.status,'pass_id',r.pass_id); end if;
  if r.status<>'pending' then raise exception 'Registration has already been reviewed'; end if;
  if p_decision='approved' then
    if ev.lifecycle_mode<>'published' or (ev.ends_at is not null and ev.ends_at<=now()) then raise exception 'Publish an active event before approving registrations'; end if;
    -- Existing gp_pass_capacity trigger enforces the shared issued-pass limit.
    insert into public.gp_passes(event_id,name,contact,tier) values(p_event,r.name,r.contact,'Standard') returning id into new_pass;
  end if;
  update public.gp_registrations set status=p_decision,pass_id=new_pass,reviewed_at=now(),reviewed_by=auth.uid() where id=r.id;
  return jsonb_build_object('status',p_decision,'pass_id',new_pass);
end; $$;
revoke all on function public.gp_team_my_roles(),public.gp_team_context(uuid),public.gp_team_set_role(uuid,uuid,text),public.gp_team_invite(uuid,text,text) from public,anon,authenticated;
grant execute on function public.gp_team_my_roles(),public.gp_team_context(uuid),public.gp_team_set_role(uuid,uuid,text),public.gp_team_invite(uuid,text,text) to authenticated;
revoke all on function public.gp_capacity_guard(),public.gp_session_schedule_guard() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
