-- Integration test for a disposable Supabase database after binding an admin.
-- Supply three different verified fixture emails as entrygo.test_admin,
-- entrygo.test_owner and entrygo.test_member in this session before running.
begin;
do $fixtures$
declare
  key text;
  account uuid;
begin
  foreach key in array array['admin','owner','member'] loop
    select id into strict account from auth.users
      where lower(email)=lower(current_setting('entrygo.test_'||key)) and email_confirmed_at is not null;
    perform set_config('entrygo.'||key||'_uid',account::text,true);
  end loop;
end;
$fixtures$;

set local role authenticated;
do $checks$
declare
  creator uuid := current_setting('entrygo.owner_uid')::uuid;
  admin uuid := current_setting('entrygo.admin_uid')::uuid;
  member uuid := current_setting('entrygo.member_uid')::uuid;
  event uuid;
  own_event uuid;
  roster jsonb;
  invitation uuid;
  form jsonb;
  code text;
begin
  perform set_config('request.jwt.claim.sub',creator::text,true);
  insert into public.gp_events(name,starts_at,lifecycle_mode)
    values ('Admin permission test',now()+interval '1 day','draft') returning id into event;
  roster:=public.gp_team_list(event);
  assert roster->>'role'='owner' and jsonb_array_length(roster->'members')=2;
  assert roster#>>'{members,0,role}'='owner' and (roster#>>'{members,0,user_id}')::uuid=creator;
  assert roster#>>'{members,1,role}'='admin' and (roster#>>'{members,1,user_id}')::uuid=admin;
  assert jsonb_array_length(roster->'invites')=0;
  begin
    update public.gp_events set admin_id=member where id=event;
    raise exception 'Admin overwrite allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.gp_events(name,starts_at,admin_id) values ('Override',now(),null);
    raise exception 'Admin override on create allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.gp_team_remove(event,admin);
    raise exception 'Admin removal allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.gp_team_set_role(event,admin,'viewer');
    raise exception 'Admin demotion allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.gp_team_invite(event,current_setting('entrygo.test_member'),'admin');
    raise exception 'Admin invitation allowed';
  exception when raise_exception then
    if sqlerrm<>'Invalid member role' then raise; end if;
  end;
  begin
    perform public.gp_team_invite(event,upper(current_setting('entrygo.test_admin')),'viewer');
    raise exception 'Admin re-invitation allowed';
  exception when raise_exception then
    if sqlerrm<>'This account already belongs to the event team' then raise; end if;
  end;
  begin
    insert into public.gp_event_members(event_id,user_id,role) values(event,member,'admin');
    raise exception 'Direct membership write allowed';
  exception when insufficient_privilege then null; end;

  invitation:=(public.gp_team_invite(event,current_setting('entrygo.test_member'),'co-organiser')->>'id')::uuid;
  perform set_config('request.jwt.claim.sub',member::text,true);
  assert public.gp_team_role(event) is null;
  assert not exists(select id from public.gp_events where id=event);
  perform public.gp_team_respond(invitation,true);
  assert public.gp_team_role(event)='co-organiser';
  assert not public.gp_team_permission(event,'administer');
  assert public.gp_rotate_code(event) is null;
  delete from public.gp_events where id=event;
  assert not found;
  begin
    perform public.gp_team_invite(event,'forbidden@example.test','viewer');
    raise exception 'Co-organiser invited someone';
  exception when insufficient_privilege then null; end;
  begin
    perform public.gp_reg_fee_set(event,1500,1);
    raise exception 'Co-organiser changed pricing';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',creator::text,true);
  begin
    perform public.gp_team_set_role(event,member,'admin');
    raise exception 'Member promotion to admin allowed';
  exception when raise_exception then
    if sqlerrm<>'Invalid member role' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  assert public.gp_team_my_roles()->>event::text='admin';
  assert public.gp_team_context(event)->>'role'='admin';
  assert public.gp_team_access_state(event)->>'role'='admin';
  assert public.gp_team_permission(event,'administer');
  assert exists(select id from public.gp_events where id=event and owner_id=creator);
  update public.gp_events set venue='Test venue' where id=event;
  assert found;
  insert into public.gp_passes(event_id,name) values (event,'Test guest');
  insert into public.gp_sessions(event_id,title,starts_at,ends_at)
    values(event,'Test session',now()+interval '25 hours',now()+interval '26 hours');
  form:=public.gp_reg_configure(event,false,'[]'::jsonb,0);
  form:=public.gp_reg_fee_set(event,1500,(form->>'revision')::integer);
  assert (form->>'fee_paise')::integer=1500;
  code:=public.gp_rotate_code(event);
  assert code is not null and public.gp_team_context(event)->>'gate_code'=code;
  begin
    perform public.gp_team_remove(event,creator);
    raise exception 'Owner removal allowed';
  exception when insufficient_privilege then null; end;
  perform public.gp_team_set_role(event,member,'viewer');
  perform public.gp_team_remove(event,member);
  invitation:=(public.gp_team_invite(event,current_setting('entrygo.test_member'),'viewer')->>'id')::uuid;
  assert jsonb_array_length(public.gp_team_list(event)->'invites')=1;
  perform public.gp_team_cancel_invite(event,invitation);
  assert jsonb_array_length(public.gp_team_list(event)->'invites')=0;
  delete from public.gp_events where id=event;
  assert found;

  insert into public.gp_events(name,starts_at) values ('Admin as creator',now()) returning id into own_event;
  roster:=public.gp_team_list(own_event);
  assert jsonb_array_length(roster->'members')=1;
  assert roster#>>'{members,0,role}'='owner' and (roster#>>'{members,0,is_admin}')::boolean;
  assert public.gp_team_my_roles()->>own_event::text='owner';
end;
$checks$;
rollback;
