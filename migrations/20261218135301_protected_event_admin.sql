-- Protected event administration. Apply after the Cashfree readiness migration.
-- For a new deployment set entrygo.event_admin_email in this transaction (see README).
-- The binding is explicit so a self-hosted copy never grants access to another site's admin.
begin;

-- Like owner_id, admin_id is a single account, outside the editable team roles.
-- Add the column BEFORE setting the default. Existing events keep their current teams.
alter table public.gp_events add column if not exists admin_id uuid references auth.users(id) on delete restrict;
create index if not exists gp_events_admin_idx on public.gp_events(admin_id) where admin_id is not null;
revoke insert(admin_id), update(admin_id), select(admin_id) on public.gp_events from public, anon, authenticated;

do $bind$
declare
  address text := nullif(lower(btrim(current_setting('entrygo.event_admin_email', true))), '');
  account uuid;
begin
  if has_column_privilege('authenticated','public.gp_events','admin_id','INSERT,UPDATE')
     or has_column_privilege('anon','public.gp_events','admin_id','INSERT,UPDATE') then
    raise exception 'Remove broad event write grants before enabling protected administration';
  end if;
  if address is not null then
    -- Resolve once as the database operator. Changing emails or registering a new
    -- account with the same email cannot claim the role.
    select id into strict account from auth.users
      where lower(email)=address and email_confirmed_at is not null
        and deleted_at is null and is_anonymous is false
        and (banned_until is null or banned_until<=now());
    execute format('alter table public.gp_events alter column admin_id set default %L::uuid',account);
  end if;
end;
$bind$;

create or replace function public.gp_team_role(p_event uuid)
returns text language sql stable security definer set search_path='' as $$
  select case when e.owner_id=auth.uid() then 'owner'
              when e.admin_id=auth.uid() then 'admin' else m.role end
  from public.gp_events e left join public.gp_event_members m on m.event_id=e.id and m.user_id=auth.uid()
  where e.id=p_event and auth.uid() is not null;
$$;

create or replace function public.gp_team_my_roles()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(q.id::text,q.role),'{}'::jsonb) from (
    select e.id,case when e.owner_id=auth.uid() then 'owner' else 'admin' end as role
    from public.gp_events e where e.owner_id=auth.uid() or e.admin_id=auth.uid()
    union all
    select m.event_id,m.role from public.gp_event_members m join public.gp_events e on e.id=m.event_id
    where m.user_id=auth.uid() and e.owner_id<>m.user_id and e.admin_id is distinct from m.user_id
  ) q;
$$;

create or replace function public.gp_team_permission(p_event uuid,p_permission text)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(case public.gp_team_role(p_event)
    when 'owner' then p_permission in ('read','settings','registrations','passes','programme','gate','team','administer')
    when 'admin' then p_permission in ('read','settings','registrations','passes','programme','gate','team','administer')
    when 'co-organiser' then p_permission in ('read','settings','registrations','passes','programme','gate','team')
    when 'registration-manager' then p_permission in ('read','registrations','passes')
    when 'programme-manager' then p_permission in ('read','programme')
    when 'gate-operator' then p_permission in ('read','gate')
    when 'viewer' then p_permission='read'
    else false end,false);
$$;

-- Existing payment deletion guards still apply to both roles.
alter policy gp_events_owner_delete on public.gp_events using (public.gp_team_permission(id,'administer'));
alter policy gp_scans_owner_delete on public.gp_scans using (public.gp_team_permission(event_id,'administer'));

create or replace function public.gp_team_list(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare ev public.gp_events;
begin
  if not public.gp_team_permission(p_event,'team') then
    raise exception 'Event unavailable' using errcode='42501';
  end if;
  select * into strict ev from public.gp_events where id=p_event;
  return jsonb_build_object(
    'event_name',ev.name,'role',public.gp_team_role(p_event),
    'members',coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id',u.id,'email',u.email,'role',m.role,'joined_at',m.joined_at,
        'is_admin',u.id is not distinct from ev.admin_id
      ) order by m.position,lower(u.email))
      from (
        select ev.owner_id as user_id,'owner' as role,null::timestamptz as joined_at,1 as position
        union all
        select ev.admin_id,'admin',ev.created_at,2 where ev.admin_id<>ev.owner_id
        union all
        select t.user_id,t.role,t.joined_at,3 from public.gp_event_members t
        where t.event_id=p_event and t.user_id<>ev.owner_id and t.user_id is distinct from ev.admin_id
      ) m join auth.users u on u.id=m.user_id
    ),'[]'::jsonb),
    'invites',case when public.gp_team_permission(p_event,'administer') then coalesce((
      select jsonb_agg(jsonb_build_object('id',i.id,'email',i.email,'role',i.role,
        'expires_at',i.expires_at,'created_at',i.created_at) order by i.created_at desc)
      from public.gp_event_invites i where i.event_id=p_event and i.status='pending' and i.expires_at>now()
    ),'[]'::jsonb) else '[]'::jsonb end
  );
end; $$;

-- Neither privileged role is stored in gp_event_members or gp_event_invites.
-- Both tables retain their five-role CHECK constraints and private writes.

create or replace function public.gp_team_invite(p_event uuid,p_email text,p_role text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare ev public.gp_events; addr text:=lower(btrim(p_email)); invitation public.gp_event_invites;
begin
  select * into ev from public.gp_events where id=p_event and public.gp_team_permission(p_event,'administer') for update;
  if not found then raise exception 'Only the owner or admin can invite organisers' using errcode='42501'; end if;
  if p_role is null or p_role not in ('co-organiser','registration-manager','programme-manager','gate-operator','viewer') then raise exception 'Invalid member role'; end if;
  if addr is null or length(addr)>254 or addr !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Enter a valid email address'; end if;
  if exists(select 1 from auth.users u where u.id in (ev.owner_id,ev.admin_id) and lower(u.email)=addr) or exists(select 1 from public.gp_event_members m join auth.users u on u.id=m.user_id where m.event_id=p_event and lower(u.email)=addr) then raise exception 'This account already belongs to the event team'; end if;
  if (select count(*) from public.gp_event_members where event_id=p_event)+(select count(*) from public.gp_event_invites where event_id=p_event and status='pending' and expires_at>now() and email<>addr)>=100 then raise exception 'Team limit reached (100 invited members and pending invitations combined)'; end if;
  insert into public.gp_event_invites(event_id,email,status,role) values(p_event,addr,'pending',p_role)
  on conflict(event_id,email) do update set role=excluded.role,status='pending',created_at=now(),expires_at=now()+interval '7 days',accepted_by=null
  returning * into invitation;
  return jsonb_build_object('id',invitation.id,'email',invitation.email,'role',invitation.role,'expires_at',invitation.expires_at);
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
    if auth.uid() in (ev.owner_id,ev.admin_id) then raise exception 'This account already belongs to the event team'; end if;
    insert into public.gp_event_members(event_id,user_id,role) values(target,auth.uid(),invitation.role) on conflict do nothing;
    update public.gp_event_invites set status='accepted',accepted_by=auth.uid() where id=p_invite;
  else
    update public.gp_event_invites set status='declined' where id=p_invite;
  end if;
  return jsonb_build_object('event_id',target,'role',invitation.role,'status',case when p_accept then 'accepted' else 'declined' end);
end; $$;

create or replace function public.gp_team_set_role(p_event uuid,p_user uuid,p_role text)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare prior text;
begin
 if p_role is null or p_role not in ('co-organiser','registration-manager','programme-manager','gate-operator','viewer') then raise exception 'Invalid member role'; end if;
 perform 1 from public.gp_events where id=p_event and admin_id is distinct from p_user and owner_id<>p_user and public.gp_team_permission(p_event,'administer') for update;
 if not found then raise exception 'You cannot change this team member' using errcode='42501'; end if;
 select role into prior from public.gp_event_members where event_id=p_event and user_id=p_user for update;
 if not found then raise exception 'Team member unavailable'; end if;
 update public.gp_event_members set role=p_role where event_id=p_event and user_id=p_user;
 if prior in ('co-organiser','gate-operator') and p_role not in ('co-organiser','gate-operator') then
   update public.gp_events set gate_code=public.gp_new_code() where id=p_event;
 end if;
 return true;
end; $$;

create or replace function public.gp_team_remove(p_event uuid,p_user uuid)
returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
  perform 1 from public.gp_events where id=p_event and admin_id is distinct from p_user and owner_id<>p_user and public.gp_team_permission(p_event,'administer') for update;
  if not found then raise exception 'You cannot change this team member' using errcode='42501'; end if;
  delete from public.gp_event_members where event_id=p_event and user_id=p_user;
  if not found then raise exception 'Team member unavailable'; end if;
  update public.gp_event_invites set status='revoked' where event_id=p_event and accepted_by=p_user and status='accepted';
  -- Gate access uses a shared bearer code: invalidate the removed member's previous code.
  update public.gp_events set gate_code=public.gp_new_code() where id=p_event;
  return true;
end; $$;

create or replace function public.gp_team_cancel_invite(p_event uuid,p_invite uuid)
returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
  perform 1 from public.gp_events where id=p_event and public.gp_team_permission(p_event,'administer') for update;
  if not found then raise exception 'Only the owner or admin can cancel invitations' using errcode='42501'; end if;
  update public.gp_event_invites set status='revoked' where id=p_invite and event_id=p_event and status='pending';
  if not found then raise exception 'Invitation unavailable'; end if;
  return true;
end; $$;

create or replace function public.gp_rotate_code(p_event uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  update public.gp_events set gate_code = public.gp_new_code()
  where id = p_event and public.gp_team_permission(p_event,'administer')
  returning gate_code into v_code;
  return v_code;
end;
$$;

create or replace function public.gp_reg_fee_set(p_event uuid,p_fee_paise integer,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare f public.gp_registration_forms;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  perform 1 from public.gp_events where id=p_event and public.gp_team_permission(p_event,'administer') for update;
  if not found then raise exception 'Only the owner or admin can change registration pricing' using errcode='42501'; end if;
  if p_fee_paise is null or (p_fee_paise<>0 and p_fee_paise not between 100 and 10000000) then raise exception 'Enter zero or an amount between INR 1 and 100000'; end if;
  select * into f from public.gp_registration_forms where event_id=p_event for update;
  if not found then raise exception 'Save the registration form before setting its price'; end if;
  if p_revision is distinct from f.revision then raise exception 'Form changed. Refresh before saving.'; end if;
  if f.fee_paise=p_fee_paise then return to_jsonb(f); end if;
  update public.gp_registration_forms set fee_paise=p_fee_paise,revision=revision+1,updated_at=now() where event_id=p_event returning * into f;
  insert into public.gp_registration_form_versions(event_id,revision,fields) values(p_event,f.revision,f.fields);
  return to_jsonb(f);
end; $$;

-- CREATE OR REPLACE retains the existing authenticated-only RPC grants.
notify pgrst,'reload schema';
commit;
