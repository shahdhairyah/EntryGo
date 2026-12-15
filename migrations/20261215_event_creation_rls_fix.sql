-- EntryGo event creation RLS repair. Apply after 20261210_role_based_access.sql.
-- INSERT ... RETURNING must authorize the new row without querying that row
-- through a STABLE permission helper (which uses the statement snapshot).
begin;
alter table public.gp_events enable row level security;
alter table public.gp_events alter column owner_id set default auth.uid();
drop policy if exists gp_events_owner_insert on public.gp_events;
create policy gp_events_owner_insert on public.gp_events
  for insert to authenticated with check (owner_id = (select auth.uid()));
drop policy if exists gp_events_owner_select on public.gp_events;
create policy gp_events_owner_select on public.gp_events
  for select to authenticated using (
    owner_id = (select auth.uid()) or public.gp_team_permission(id,'read')
  );
-- Retain the existing column grants and update/delete policies.
notify pgrst, 'reload schema';
commit;
