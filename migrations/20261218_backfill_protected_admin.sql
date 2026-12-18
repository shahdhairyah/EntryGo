-- EntryGo: repair missing protected administrator on EXISTING events.
-- Run once in Supabase SQL Editor for the EntryGo project.
-- Requires the protected_event_admin migration already installed.
begin;

do $repair$
declare
  v_admin uuid;
  v_conflicts integer;
begin
  select id into strict v_admin
  from auth.users
  where lower(email) = 'admin@shahdhairyah.in'
    and email_confirmed_at is not null
    and deleted_at is null
    and is_anonymous is false
    and (banned_until is null or banned_until <= now());

  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='gp_events' and column_name='admin_id'
  ) then
    raise exception 'Install the protected_event_admin migration first';
  end if;

  select count(*) into v_conflicts
  from public.gp_events
  where admin_id is not null and admin_id <> v_admin;
  if v_conflicts > 0 then
    raise exception '% events already belong to another protected admin; manual review required', v_conflicts;
  end if;

  -- Repair pre-existing events, including those created before protected admins existed.
  update public.gp_events set admin_id = v_admin where admin_id is null;

  -- Preserve automatic assignment on every future event and duplicate.
  execute format(
    'alter table public.gp_events alter column admin_id set default %L::uuid',
    v_admin
  );

  -- Verify the full backfill before committing.
  if exists (select 1 from public.gp_events where admin_id is distinct from v_admin) then
    raise exception 'Protected admin backfill incomplete';
  end if;
end;
$repair$;

-- The owner, protected admin, and permitted team roles can read event rows.
-- The browser event library queries gp_events directly, so this RLS policy matters.
drop policy if exists gp_events_owner_select on public.gp_events;
create policy gp_events_owner_select on public.gp_events
  for select to authenticated
  using (owner_id = (select auth.uid()) or public.gp_team_permission(id,'read'));

drop policy if exists gp_events_owner_update on public.gp_events;
create policy gp_events_owner_update on public.gp_events
  for update to authenticated
  using (public.gp_team_permission(id,'settings'))
  with check (public.gp_team_permission(id,'settings'));

-- Admin remains a protected column: authenticated clients cannot overwrite it.
revoke insert(admin_id), update(admin_id) on public.gp_events from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;

-- Post-run diagnostic: should show all events with the protected admin.
select count(*) as total_events,
       count(*) filter (where admin_id = (
         select id from auth.users where lower(email)='admin@shahdhairyah.in'
       )) as events_with_protected_admin,
       count(*) filter (where admin_id is null) as missing_admin
from public.gp_events;
