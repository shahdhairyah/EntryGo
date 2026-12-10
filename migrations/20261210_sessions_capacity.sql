-- EntryGo session planning and event capacity. Apply manual_admission_fix first.
-- Additive migration; no existing event, pass or admission records are removed.
begin;
alter table public.gp_events add column if not exists max_attendees integer;
do $migration$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.gp_events'::regclass and conname='gp_events_capacity_valid') then
    alter table public.gp_events add constraint gp_events_capacity_valid check (max_attendees is null or max_attendees between 1 and 1000000);
  end if;
end;
$migration$;
grant insert (max_attendees), update (max_attendees) on public.gp_events to authenticated;

create table if not exists public.gp_sessions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.gp_events(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  venue text not null default '' check (char_length(venue)<=120),
  speaker text not null default '' check (char_length(speaker)<=120),
  notes text not null default '' check (char_length(notes)<=1000),
  created_at timestamptz not null default now()
);
create index if not exists gp_sessions_event_schedule on public.gp_sessions(event_id, starts_at, id);
alter table public.gp_sessions enable row level security;
revoke all on public.gp_sessions from public,anon,authenticated;
grant select,delete on public.gp_sessions to authenticated;
grant insert (event_id,title,starts_at,ends_at,venue,speaker,notes), update (title,starts_at,ends_at,venue,speaker,notes) on public.gp_sessions to authenticated;
drop policy if exists gp_sessions_owner on public.gp_sessions;
create policy gp_sessions_owner on public.gp_sessions for all to authenticated
using (exists (select 1 from public.gp_events e where e.id=gp_sessions.event_id and e.owner_id=(select auth.uid())))
with check (exists (select 1 from public.gp_events e where e.id=gp_sessions.event_id and e.owner_id=(select auth.uid())));

-- Write the parent row to serialize concurrent issuance and schedule edits.
-- A conflicting transaction at higher isolation must retry rather than overbook.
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
    where e.id=new.event_id and (auth.uid() is null or e.owner_id=auth.uid())
    returning e.max_attendees into v_limit;
  if not found then raise exception 'Event unavailable' using errcode='42501'; end if;
  if v_limit is not null then
    select count(*) into v_count from public.gp_passes where event_id=new.event_id;
    if v_count>=v_limit then raise exception 'Event capacity reached. No more passes can be issued.' using errcode='23514'; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists gp_pass_capacity on public.gp_passes;
create trigger gp_pass_capacity before insert or update of event_id on public.gp_passes
for each row execute function public.gp_capacity_guard();

create or replace function public.gp_session_schedule_guard()
returns trigger language plpgsql volatile security definer set search_path=''
as $$
declare v_start timestamptz; v_end timestamptz;
begin
  if tg_op='UPDATE' then
    if new.event_id<>old.event_id then raise exception 'Moving a session to another event is not supported' using errcode='23514'; end if;
  end if;
  update public.gp_events e set max_attendees=e.max_attendees
    where e.id=new.event_id and (auth.uid() is null or e.owner_id=auth.uid())
    returning e.starts_at,e.ends_at into v_start,v_end;
  if not found then raise exception 'Event unavailable' using errcode='42501'; end if;
  if new.starts_at<v_start or new.ends_at<=new.starts_at or (v_end is not null and new.ends_at>v_end) then
    raise exception 'Session must be within the event schedule' using errcode='23514';
  end if;
  return new;
end;
$$;
drop trigger if exists gp_session_schedule on public.gp_sessions;
create trigger gp_session_schedule before insert or update on public.gp_sessions
for each row execute function public.gp_session_schedule_guard();

create or replace function public.gp_event_limits_guard()
returns trigger language plpgsql volatile security definer set search_path=''
as $$
begin
  if new.max_attendees is distinct from old.max_attendees and new.max_attendees is not null then
    if (select count(*) from public.gp_passes where event_id=old.id)>new.max_attendees then
      raise exception 'Capacity cannot be lower than the number of issued passes' using errcode='23514';
    end if;
  end if;
  if new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at then
    if exists(select 1 from public.gp_sessions s where s.event_id=old.id and (s.starts_at<new.starts_at or (new.ends_at is not null and s.ends_at>new.ends_at))) then
      raise exception 'Adjust existing sessions before changing the event schedule' using errcode='23514';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists gp_event_limits on public.gp_events;
create trigger gp_event_limits before update of max_attendees,starts_at,ends_at on public.gp_events
for each row execute function public.gp_event_limits_guard();
revoke all on function public.gp_capacity_guard(),public.gp_session_schedule_guard(),public.gp_event_limits_guard() from public,anon,authenticated;
notify pgrst, 'reload schema';
commit;
