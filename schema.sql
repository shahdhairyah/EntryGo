-- GatePass: free QR entry passes for college club events
--
-- Run this whole file once in the Supabase SQL editor (Dashboard → SQL Editor → New query → paste → Run).
-- It is idempotent: running it again changes nothing. Every object it creates is prefixed gp_,
-- so it can share a Supabase project with other apps.
--
-- Security model
--   • Organisers sign in (Supabase Auth). They own their events, passes and scans through RLS.
--   • Attendees never sign in. A pass is read by its 32-character random token through gp_pass(),
--     which returns that one pass and nothing else.
--   • Gate staff never sign in. They hold the event's 8-character gate code. Every staff action
--     (join, scan, look up, counter) is a SECURITY DEFINER function that checks the code first.
--   • The first scan of a pass is recorded by one INSERT guarded by a unique partial index
--     (gp_scans_first_once), so two gates can never both accept the same pass.

-- ─────────────────────────────────────────────────────────────── helpers

create extension if not exists pgcrypto with schema extensions;

-- 8 characters from a 31-letter alphabet without look-alikes (no I, L, O, 0, 1): 31^8 ≈ 8.5 × 10^11.
create or replace function public.gp_new_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  b bytea;
  i int;
  v int;
  v_out text := '';
begin
  while char_length(v_out) < 8 loop
    b := extensions.gen_random_bytes(16);
    for i in 0..15 loop
      v := get_byte(b, i);
      if v < 248 and char_length(v_out) < 8 then          -- 248 = 31 × 8, rejection keeps it unbiased
        v_out := v_out || substr(alphabet, (v % 31) + 1, 1);
      end if;
    end loop;
  end loop;
  return v_out;
end;
$$;

-- 24 random bytes → 32 URL-safe characters (192 bits). Unguessable.
create or replace function public.gp_new_token()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  select translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
$$;

-- Accepts "abcd-2345", "ABCD 2345", etc.
create or replace function public.gp_norm_code(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- ─────────────────────────────────────────────────────────────── tables

create table if not exists public.gp_events (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  club        text not null default '' check (char_length(club) <= 80),
  starts_at   timestamptz not null,
  venue       text not null default '' check (char_length(venue) <= 120),
  art         smallint not null default 0 check (art between 0 and 9),
  gate_code   text not null unique default public.gp_new_code() check (gate_code ~ '^[A-HJKMNP-Z2-9]{8}$'),
  qr_active   boolean not null default false,
  qr_auto_hours numeric not null default 0,
  created_at  timestamptz not null default now()
);
alter table public.gp_events add column if not exists qr_active boolean not null default false;
alter table public.gp_events add column if not exists qr_auto_hours numeric not null default 0;
create index if not exists gp_events_owner_idx on public.gp_events (owner_id, starts_at desc);

create table if not exists public.gp_passes (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.gp_events (id) on delete cascade,
  token       text not null unique default public.gp_new_token() check (char_length(token) >= 32),
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  contact     text not null default '' check (char_length(contact) <= 160),
  tier        text not null default 'Standard' check (char_length(tier) <= 40),
  created_at  timestamptz not null default now()
);
alter table public.gp_passes add column if not exists tier text not null default 'Standard';
create index if not exists gp_passes_event_idx on public.gp_passes (event_id, created_at);

-- Every scan of a known pass. is_first marks the one that let the person in.
create table if not exists public.gp_scans (
  id          bigint generated always as identity primary key,
  event_id    uuid not null references public.gp_events (id) on delete cascade,
  pass_id     uuid not null references public.gp_passes (id) on delete cascade,
  is_first    boolean not null,
  gate        text not null default 'Gate' check (char_length(gate) between 1 and 40),
  device      text not null default '' check (char_length(device) <= 40),
  scanned_at  timestamptz not null default now()
);
-- The rule the whole app rests on: at most one accepted scan per pass.
create unique index if not exists gp_scans_first_once on public.gp_scans (pass_id) where is_first;
create index if not exists gp_scans_event_idx on public.gp_scans (event_id, scanned_at desc);
create index if not exists gp_scans_pass_idx on public.gp_scans (pass_id);

-- ─────────────────────────────────────────────────────────────── privileges + RLS

alter table public.gp_events enable row level security;
alter table public.gp_passes enable row level security;
alter table public.gp_scans  enable row level security;

revoke all on public.gp_events, public.gp_passes, public.gp_scans from anon, authenticated;

grant select, delete on public.gp_events to authenticated;
grant insert (name, club, starts_at, venue, art) on public.gp_events to authenticated;
grant update (name, club, starts_at, venue, art) on public.gp_events to authenticated;

grant select, delete on public.gp_passes to authenticated;
grant insert (event_id, name, contact, tier) on public.gp_passes to authenticated;
grant update (name, contact, tier) on public.gp_passes to authenticated;

-- Ensure anon has access for public pass lookup RPCs if needed
grant select on public.gp_passes to anon;

grant select, delete on public.gp_scans to authenticated;   -- no direct insert: scans go through gp_scan()

drop policy if exists gp_events_owner_select on public.gp_events;
create policy gp_events_owner_select on public.gp_events
  for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists gp_events_owner_insert on public.gp_events;
create policy gp_events_owner_insert on public.gp_events
  for insert to authenticated with check (owner_id = (select auth.uid()));
drop policy if exists gp_events_owner_update on public.gp_events;
create policy gp_events_owner_update on public.gp_events
  for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
drop policy if exists gp_events_owner_delete on public.gp_events;
create policy gp_events_owner_delete on public.gp_events
  for delete to authenticated using (owner_id = (select auth.uid()));

drop policy if exists gp_passes_owner_all on public.gp_passes;
create policy gp_passes_owner_all on public.gp_passes
  for all to authenticated
  using (exists (select 1 from public.gp_events e where e.id = gp_passes.event_id and e.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.gp_events e where e.id = gp_passes.event_id and e.owner_id = (select auth.uid())));

drop policy if exists gp_scans_owner_select on public.gp_scans;
create policy gp_scans_owner_select on public.gp_scans
  for select to authenticated
  using (exists (select 1 from public.gp_events e where e.id = gp_scans.event_id and e.owner_id = (select auth.uid())));
drop policy if exists gp_scans_owner_delete on public.gp_scans;
create policy gp_scans_owner_delete on public.gp_scans
  for delete to authenticated
  using (exists (select 1 from public.gp_events e where e.id = gp_scans.event_id and e.owner_id = (select auth.uid())));

-- ─────────────────────────────────────────────────────────────── attendee: read one pass

create or replace function public.gp_pass(p_token text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'name', p.name,
    'contact', p.contact,
    'tier', coalesce(p.tier, 'Standard'),
    'event', json_build_object(
      'id', e.id, 
      'name', e.name, 
      'club', e.club, 
      'starts_at', e.starts_at, 
      'venue', e.venue, 
      'art', e.art, 
      'qr_active', coalesce(e.qr_active, false),
      'qr_auto_hours', coalesce(e.qr_auto_hours, 0)
    ),
    'checked_in_at', s.scanned_at,
    'gate', s.gate,
    'qr_active', coalesce(e.qr_active, false),
    'qr_auto_hours', coalesce(e.qr_auto_hours, 0)
  )
  from public.gp_passes p
  join public.gp_events e on e.id = p.event_id
  left join public.gp_scans s on s.pass_id = p.id and s.is_first
  where p.token = p_token and char_length(p_token) >= 32;
$$;

-- ─────────────────────────────────────────────────────────────── gate staff

create or replace function public.gp_counts(p_event uuid)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'total',   (select count(*) from public.gp_passes where event_id = p_event),
    'checked', (select count(*) from public.gp_scans where event_id = p_event and is_first),
    'bounced', (select count(*) from public.gp_scans where event_id = p_event and not is_first)
  );
$$;

-- Join a gate: returns the event (no passes) or null for a wrong code.
create or replace function public.gp_gate_join(p_code text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'event_id', e.id, 'name', e.name, 'club', e.club, 'starts_at', e.starts_at, 'venue', e.venue, 'art', e.art,
    'counts', public.gp_counts(e.id)
  )
  from public.gp_events e
  where e.gate_code = public.gp_norm_code(p_code);
$$;

-- Internal: admit a pass. The INSERT … ON CONFLICT on gp_scans_first_once is the atomic step.
create or replace function public.gp_admit(p_event uuid, p_pass uuid, p_name text, p_gate text, p_device text, p_tier text default 'Standard')
returns json
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_gate   text := left(coalesce(nullif(btrim(p_gate), ''), 'Gate'), 40);
  v_device text := left(coalesce(p_device, ''), 40);
  v_tier   text := left(coalesce(nullif(btrim(p_tier), ''), 'Standard'), 40);
  v_first  public.gp_scans;
  v_tries  int;
begin
  insert into public.gp_scans (event_id, pass_id, is_first, gate, device)
  values (p_event, p_pass, true, v_gate, v_device)
  on conflict (pass_id) where is_first do nothing
  returning * into v_first;

  if found then
    return json_build_object('status', 'ok', 'name', p_name, 'tier', v_tier, 'scanned_at', v_first.scanned_at,
                             'gate', v_first.gate, 'counts', public.gp_counts(p_event));
  end if;

  -- Someone got in on this pass already. Log the attempt and report the first scan.
  select * into v_first from public.gp_scans where pass_id = p_pass and is_first;
  insert into public.gp_scans (event_id, pass_id, is_first, gate, device)
  values (p_event, p_pass, false, v_gate, v_device);
  select count(*) into v_tries from public.gp_scans where pass_id = p_pass and not is_first;

  return json_build_object('status', 'dup', 'name', p_name, 'tier', v_tier, 'first_at', v_first.scanned_at,
                           'first_gate', v_first.gate, 'same_device', v_first.device = v_device and v_device <> '',
                           'repeats', v_tries, 'counts', public.gp_counts(p_event));
end;
$$;

-- Scan a pass token at the gate.
create or replace function public.gp_scan(p_code text, p_token text, p_gate text default 'Gate', p_device text default '')
returns json
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_event uuid;
  v_pass  public.gp_passes;
begin
  select id into v_event from public.gp_events where gate_code = public.gp_norm_code(p_code);
  if v_event is null then
    return json_build_object('status', 'bad_code');
  end if;

  select * into v_pass from public.gp_passes where token = p_token;
  if not found then
    return json_build_object('status', 'unknown');
  end if;
  if v_pass.event_id <> v_event then
    return json_build_object('status', 'wrong_event');
  end if;

  return public.gp_admit(v_event, v_pass.id, v_pass.name, p_gate, p_device, coalesce(v_pass.tier, 'Standard'));
end;
$$;

-- Dead phone at the gate: look a guest up by name (contact is masked).
create or replace function public.gp_gate_find(p_code text, p_query text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(r order by r.name), '[]'::json)
  from (
    select p.id, p.name, coalesce(p.tier, 'Standard') as tier,
           case when p.contact = '' then ''
                when position('@' in p.contact) > 0
                  then left(p.contact, 2) || '•••' || substr(p.contact, position('@' in p.contact))
                else '•••' || right(regexp_replace(p.contact, '\D', '', 'g'), 4)
           end as hint,
           s.scanned_at as checked_in_at, s.gate
    from public.gp_events e
    join public.gp_passes p on p.event_id = e.id
    left join public.gp_scans s on s.pass_id = p.id and s.is_first
    where e.gate_code = public.gp_norm_code(p_code)
      and char_length(btrim(coalesce(p_query, ''))) >= 2
      and p.name ilike '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
    order by p.name
    limit 8
  ) r;
$$;

-- Admit someone found by name.
create or replace function public.gp_gate_admit(p_code text, p_pass uuid, p_gate text default 'Gate', p_device text default '')
returns json
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_event uuid;
  v_pass  public.gp_passes;
begin
  select e.id, p.id, p.name, coalesce(p.tier, 'Standard') into v_event, v_pass.id, v_pass.name, v_pass.tier
  from public.gp_events e join public.gp_passes p on p.event_id = e.id
  where e.gate_code = public.gp_norm_code(p_code) and p.id = p_pass;
  if v_event is null then
    return json_build_object('status', 'unknown');
  end if;
  return public.gp_admit(v_event, v_pass.id, v_pass.name, p_gate, p_device, v_pass.tier);
end;
$$;

-- Live counter + the last few scans, for gate phones (they poll this).
create or replace function public.gp_gate_stats(p_code text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'counts', public.gp_counts(e.id),
    'recent', coalesce((
      select json_agg(x order by x.scanned_at desc)
      from (
        select p.name, coalesce(p.tier, 'Standard') as tier, s.gate, s.is_first, s.scanned_at
        from public.gp_scans s join public.gp_passes p on p.id = s.pass_id
        where s.event_id = e.id
        order by s.scanned_at desc
        limit 6
      ) x
    ), '[]'::json)
  )
  from public.gp_events e
  where e.gate_code = public.gp_norm_code(p_code);
$$;

-- ─────────────────────────────────────────────────────────────── organiser helpers

-- New gate code (old one stops working immediately).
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
  where id = p_event and owner_id = auth.uid()
  returning gate_code into v_code;
  return v_code;
end;
$$;

-- ─────────────────────────────────────────────────────────────── function privileges

revoke all on function public.gp_new_code()                              from public, anon, authenticated;
revoke all on function public.gp_new_token()                             from public, anon, authenticated;
revoke all on function public.gp_counts(uuid)                            from public, anon, authenticated;
revoke all on function public.gp_admit(uuid, uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.gp_pass(text)                              from public;
revoke all on function public.gp_gate_join(text)                         from public;
revoke all on function public.gp_scan(text, text, text, text)            from public;
revoke all on function public.gp_gate_find(text, text)                   from public;
revoke all on function public.gp_gate_admit(text, uuid, text, text)      from public;
revoke all on function public.gp_gate_stats(text)                        from public;
revoke all on function public.gp_rotate_code(uuid)                       from public, anon;

-- Column defaults call these as the inserting user.
grant execute on function public.gp_new_code()  to authenticated;
grant execute on function public.gp_new_token() to authenticated;

grant execute on function public.gp_pass(text)                         to anon, authenticated;
grant execute on function public.gp_gate_join(text)                    to anon, authenticated;
grant execute on function public.gp_scan(text, text, text, text)       to anon, authenticated;
grant execute on function public.gp_gate_find(text, text)              to anon, authenticated;
grant execute on function public.gp_gate_admit(text, uuid, text, text) to anon, authenticated;
grant execute on function public.gp_gate_stats(text)                   to anon, authenticated;
grant execute on function public.gp_rotate_code(uuid)                  to authenticated;

-- ─────────────────────────────────────────────────────────────── realtime (organiser's live counter)

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'gp_scans') then
    alter publication supabase_realtime add table public.gp_scans;
  end if;
end;
$$;

-- Event lifecycle upgrade (also available as migrations/20261210_event_lifecycle.sql)
-- EntryGo event lifecycle and multi-day scheduling (existing schema.sql installations).
begin;
alter table public.gp_events
  add column if not exists ends_at timestamptz,
  add column if not exists lifecycle_mode text not null default 'published',
  add column if not exists event_template text not null default 'custom';
do $migration$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.gp_events'::regclass and conname='gp_events_valid_end') then
    alter table public.gp_events add constraint gp_events_valid_end check (ends_at is null or ends_at > starts_at);
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.gp_events'::regclass and conname='gp_events_valid_lifecycle') then
    alter table public.gp_events add constraint gp_events_valid_lifecycle check (lifecycle_mode in ('draft','published','archived'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.gp_events'::regclass and conname='gp_events_valid_template') then
    alter table public.gp_events add constraint gp_events_valid_template check (event_template in ('custom','hackathon','conference','college_fest'));
  end if;
end;
$migration$;
grant insert (ends_at, lifecycle_mode, event_template), update (ends_at, lifecycle_mode, event_template) on public.gp_events to authenticated;
create or replace function public.gp_admit(p_event uuid, p_pass uuid, p_name text, p_gate text, p_device text, p_tier text default 'Standard')
returns json
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_gate   text := left(coalesce(nullif(btrim(p_gate), ''), 'Gate'), 40);
  v_device text := left(coalesce(p_device, ''), 40);
  v_tier   text := left(coalesce(nullif(btrim(p_tier), ''), 'Standard'), 40);
  v_first  public.gp_scans;
  v_tries  int;
  v_mode text;
  v_end timestamptz;
begin
  select lifecycle_mode, ends_at into v_mode, v_end from public.gp_events where id=p_event for share;
  if not found then return json_build_object('status','unknown'); end if;
  if v_mode in ('draft','archived') then return json_build_object('status','event_closed','lifecycle',v_mode); end if;
  if v_end is not null and now() >= v_end then return json_build_object('status','event_closed','lifecycle','completed'); end if;
  insert into public.gp_scans (event_id, pass_id, is_first, gate, device)
  values (p_event, p_pass, true, v_gate, v_device)
  on conflict (pass_id) where is_first do nothing
  returning * into v_first;

  if found then
    return json_build_object('status', 'ok', 'name', p_name, 'tier', v_tier, 'scanned_at', v_first.scanned_at,
                             'gate', v_first.gate, 'counts', public.gp_counts(p_event));
  end if;

  -- Someone got in on this pass already. Log the attempt and report the first scan.
  select * into v_first from public.gp_scans where pass_id = p_pass and is_first;
  insert into public.gp_scans (event_id, pass_id, is_first, gate, device)
  values (p_event, p_pass, false, v_gate, v_device);
  select count(*) into v_tries from public.gp_scans where pass_id = p_pass and not is_first;

  return json_build_object('status', 'dup', 'name', p_name, 'tier', v_tier, 'first_at', v_first.scanned_at,
                           'first_gate', v_first.gate, 'same_device', v_first.device = v_device and v_device <> '',
                           'repeats', v_tries, 'counts', public.gp_counts(p_event));
end;
$$;
create or replace function public.gp_pass(p_token text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'name', p.name,
    'contact', p.contact,
    'tier', coalesce(p.tier, 'Standard'),
    'event', json_build_object(
      'id', e.id, 
      'name', e.name, 
      'club', e.club, 
      'starts_at', e.starts_at,
      'ends_at', e.ends_at,
      'lifecycle_mode', e.lifecycle_mode, 
      'venue', e.venue, 
      'art', e.art, 
      'qr_active', coalesce(e.qr_active, false),
      'qr_auto_hours', coalesce(e.qr_auto_hours, 0)
    ),
    'checked_in_at', s.scanned_at,
    'gate', s.gate,
    'qr_active', coalesce(e.qr_active, false),
    'qr_auto_hours', coalesce(e.qr_auto_hours, 0)
  )
  from public.gp_passes p
  join public.gp_events e on e.id = p.event_id
  left join public.gp_scans s on s.pass_id = p.id and s.is_first
  where p.token = p_token and char_length(p_token) >= 32;
$$;
create or replace function public.gp_gate_join(p_code text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'event_id', e.id, 'name', e.name, 'club', e.club, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'lifecycle_mode', e.lifecycle_mode, 'venue', e.venue, 'art', e.art,
    'counts', public.gp_counts(e.id)
  )
  from public.gp_events e
  where e.gate_code = public.gp_norm_code(p_code);
$$;
revoke all on function public.gp_admit(uuid,uuid,text,text,text,text) from public,anon,authenticated;
revoke all on function public.gp_pass(text), public.gp_gate_join(text) from public;
grant execute on function public.gp_pass(text), public.gp_gate_join(text) to anon,authenticated;
notify pgrst, 'reload schema';
commit;

-- Manual admission overload repair (also available as migrations/20261210_manual_admission_fix.sql)
-- EntryGo manual admission repair. Safe to run after the lifecycle migration, or directly on the existing EntryGo schema.
-- Preserves all event, pass, token and scan records. No CASCADE or data deletion.
begin;
alter table public.gp_events
  add column if not exists ends_at timestamptz,
  add column if not exists lifecycle_mode text not null default 'published',
  add column if not exists event_template text not null default 'custom';
do $migration$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.gp_events'::regclass and conname='gp_events_valid_end') then
    alter table public.gp_events add constraint gp_events_valid_end check (ends_at is null or ends_at > starts_at);
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.gp_events'::regclass and conname='gp_events_valid_lifecycle') then
    alter table public.gp_events add constraint gp_events_valid_lifecycle check (lifecycle_mode in ('draft','published','archived'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.gp_events'::regclass and conname='gp_events_valid_template') then
    alter table public.gp_events add constraint gp_events_valid_template check (event_template in ('custom','hackathon','conference','college_fest'));
  end if;
end;
$migration$;
grant insert (ends_at, lifecycle_mode, event_template), update (ends_at, lifecycle_mode, event_template) on public.gp_events to authenticated;
create or replace function public.gp_admit(p_event uuid, p_pass uuid, p_name text, p_gate text, p_device text, p_tier text default 'Standard')
returns json
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_gate   text := left(coalesce(nullif(btrim(p_gate), ''), 'Gate'), 40);
  v_device text := left(coalesce(p_device, ''), 40);
  v_tier   text := left(coalesce(nullif(btrim(p_tier), ''), 'Standard'), 40);
  v_first  public.gp_scans;
  v_tries  int;
  v_mode text;
  v_end timestamptz;
begin
  select lifecycle_mode, ends_at into v_mode, v_end from public.gp_events where id=p_event for share;
  if not found then return json_build_object('status','unknown'); end if;
  if v_mode in ('draft','archived') then return json_build_object('status','event_closed','lifecycle',v_mode); end if;
  if v_end is not null and now() >= v_end then return json_build_object('status','event_closed','lifecycle','completed'); end if;
  -- A pass must belong to the same event. Lock it against concurrent deletion.
  perform 1 from public.gp_passes where id=p_pass and event_id=p_event for key share;
  if not found then return json_build_object('status','unknown'); end if;
  insert into public.gp_scans (event_id, pass_id, is_first, gate, device)
  values (p_event, p_pass, true, v_gate, v_device)
  on conflict (pass_id) where is_first do nothing
  returning * into v_first;

  if found then
    return json_build_object('status', 'ok', 'name', p_name, 'tier', v_tier, 'scanned_at', v_first.scanned_at,
                             'gate', v_first.gate, 'counts', public.gp_counts(p_event));
  end if;

  -- Someone got in on this pass already. Log the attempt and report the first scan.
  select * into v_first from public.gp_scans where pass_id = p_pass and is_first;
  insert into public.gp_scans (event_id, pass_id, is_first, gate, device)
  values (p_event, p_pass, false, v_gate, v_device);
  select count(*) into v_tries from public.gp_scans where pass_id = p_pass and not is_first;

  return json_build_object('status', 'dup', 'name', p_name, 'tier', v_tier, 'first_at', v_first.scanned_at,
                           'first_gate', v_first.gate, 'same_device', v_first.device = v_device and v_device <> '',
                           'repeats', v_tries, 'counts', public.gp_counts(p_event));
end;
$$;
create or replace function public.gp_pass(p_token text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'name', p.name,
    'contact', p.contact,
    'tier', coalesce(p.tier, 'Standard'),
    'event', json_build_object(
      'id', e.id, 
      'name', e.name, 
      'club', e.club, 
      'starts_at', e.starts_at,
      'ends_at', e.ends_at,
      'lifecycle_mode', e.lifecycle_mode, 
      'venue', e.venue, 
      'art', e.art, 
      'qr_active', coalesce(e.qr_active, false),
      'qr_auto_hours', coalesce(e.qr_auto_hours, 0)
    ),
    'checked_in_at', s.scanned_at,
    'gate', s.gate,
    'qr_active', coalesce(e.qr_active, false),
    'qr_auto_hours', coalesce(e.qr_auto_hours, 0)
  )
  from public.gp_passes p
  join public.gp_events e on e.id = p.event_id
  left join public.gp_scans s on s.pass_id = p.id and s.is_first
  where p.token = p_token and char_length(p_token) >= 32;
$$;
create or replace function public.gp_gate_join(p_code text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'event_id', e.id, 'name', e.name, 'club', e.club, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'lifecycle_mode', e.lifecycle_mode, 'venue', e.venue, 'art', e.art,
    'counts', public.gp_counts(e.id)
  )
  from public.gp_events e
  where e.gate_code = public.gp_norm_code(p_code);
$$;
revoke all on function public.gp_admit(uuid,uuid,text,text,text,text) from public,anon,authenticated;
revoke all on function public.gp_pass(text), public.gp_gate_join(text) from public;
grant execute on function public.gp_pass(text), public.gp_gate_join(text) to anon,authenticated;
-- Both public gate RPCs must be replaced in the deployed database, not only in schema.sql.
create unique index if not exists gp_scans_first_once on public.gp_scans (pass_id) where is_first;
create or replace function public.gp_scan(p_code text, p_token text, p_gate text default 'Gate', p_device text default '')
returns json
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_event uuid;
  v_pass  public.gp_passes;
begin
  select id into v_event from public.gp_events where gate_code = public.gp_norm_code(p_code);
  if v_event is null then
    return json_build_object('status', 'bad_code');
  end if;

  select * into v_pass from public.gp_passes where token = p_token;
  if not found then
    return json_build_object('status', 'unknown');
  end if;
  if v_pass.event_id <> v_event then
    return json_build_object('status', 'wrong_event');
  end if;

  return public.gp_admit(v_event, v_pass.id, v_pass.name, p_gate, p_device, coalesce(v_pass.tier, 'Standard'));
end;
$$;
create or replace function public.gp_gate_admit(p_code text, p_pass uuid, p_gate text default 'Gate', p_device text default '')
returns json
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_event uuid;
  v_pass  public.gp_passes;
begin
  select id into v_event from public.gp_events where gate_code = public.gp_norm_code(p_code);
  if v_event is null then return json_build_object('status','bad_code'); end if;
  select * into v_pass from public.gp_passes where id=p_pass and event_id=v_event;
  if not found then return json_build_object('status','unknown'); end if;
  -- Explicit six-argument call: never resolve the legacy five-argument overload.
  return public.gp_admit(v_event, v_pass.id, v_pass.name, p_gate, p_device, coalesce(v_pass.tier, 'Standard'));
end;
$$;
revoke all on function public.gp_scan(text,text,text,text), public.gp_gate_admit(text,uuid,text,text) from public;
grant execute on function public.gp_scan(text,text,text,text), public.gp_gate_admit(text,uuid,text,text) to anon,authenticated;
-- Remove the obsolete overload only after the known callers have been replaced.
-- RESTRICT intentionally fails safely if a custom database object still depends on it.
drop function if exists public.gp_admit(uuid,uuid,text,text,text) restrict;
revoke all on function public.gp_admit(uuid,uuid,text,text,text,text) from public,anon,authenticated;
notify pgrst, 'reload schema';
commit;

-- Session planning and event capacity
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
