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

-- Public registration and approval workflow
-- EntryGo public registration. Apply sessions/capacity migration first.
-- Existing events, passes and scans are preserved. Public registration is off by default.
begin;
create table if not exists public.gp_registration_forms (
  event_id uuid primary key references public.gp_events(id) on delete cascade,
  is_open boolean not null default false,
  revision integer not null default 1,
  fields jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.gp_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.gp_events(id) on delete cascade,
  receipt_hash text not null unique,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  answers jsonb not null,
  contact text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  pass_id uuid unique references public.gp_passes(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null
);
create index if not exists gp_registrations_event_idx on public.gp_registrations(event_id,created_at desc,id);
create table if not exists public.gp_registration_unique (
  event_id uuid not null references public.gp_events(id) on delete cascade,
  field_key text not null,
  normalized text not null,
  registration_id uuid not null references public.gp_registrations(id) on delete cascade,
  primary key(event_id,field_key,normalized)
);
alter table public.gp_registration_forms enable row level security;
alter table public.gp_registrations enable row level security;
alter table public.gp_registration_unique enable row level security;
revoke all on public.gp_registration_forms,public.gp_registrations,public.gp_registration_unique from public,anon,authenticated;
grant select on public.gp_registration_forms,public.gp_registrations to authenticated;
drop policy if exists gp_registration_forms_owner on public.gp_registration_forms;
create policy gp_registration_forms_owner on public.gp_registration_forms for select to authenticated
using (exists(select 1 from public.gp_events e where e.id=gp_registration_forms.event_id and e.owner_id=(select auth.uid())));
drop policy if exists gp_registrations_owner on public.gp_registrations;
create policy gp_registrations_owner on public.gp_registrations for select to authenticated
using (exists(select 1 from public.gp_events e where e.id=gp_registrations.event_id and e.owner_id=(select auth.uid())));

-- Validate and canonicalize the form. Stable keys are separate from display labels.
create or replace function public.gp_reg_validate_fields(p_fields jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare f jsonb; opt jsonb; k text; t text; label text; keys text[]:='{}'; opts text[]; out_fields jsonb:='[]'::jsonb; req boolean; uniq boolean;
begin
  if jsonb_typeof(p_fields) is distinct from 'array' then raise exception 'Fields must be an array'; end if;
  if jsonb_array_length(p_fields)>20 then raise exception 'Maximum 20 custom fields'; end if;
  for f in select value from jsonb_array_elements(p_fields) loop
    if jsonb_typeof(f) is distinct from 'object' then raise exception 'Invalid field'; end if;
    k:=f->>'key'; t:=f->>'type'; label:=btrim(coalesce(f->>'label',''));
    if k is null or k !~ '^[a-z][a-z0-9_]{0,39}$' or k=any(keys) or k='name' then raise exception 'Invalid or repeated field key'; end if;
    if t is null or t not in ('text','email','phone','number','select','textarea') or char_length(label) not between 1 and 80 then raise exception 'Invalid field type or label'; end if;
    if jsonb_typeof(f->'required') is distinct from 'boolean' or jsonb_typeof(f->'unique') is distinct from 'boolean' then raise exception 'Invalid field flags'; end if;
    req:=(f->>'required')::boolean; uniq:=(f->>'unique')::boolean;
    if uniq and not req then raise exception 'Unique fields must be required'; end if;
    if uniq and t='textarea' then raise exception 'Long text cannot be unique'; end if;
    keys:=array_append(keys,k); opts:='{}';
    if t='select' then
      if jsonb_typeof(f->'options') is distinct from 'array' then raise exception 'Select fields require options'; end if;
      if jsonb_array_length(f->'options') not between 1 and 30 then raise exception 'Select fields need 1–30 options'; end if;
      for opt in select value from jsonb_array_elements(f->'options') loop
        if jsonb_typeof(opt) is distinct from 'string' then raise exception 'Invalid option'; end if;
        if char_length(btrim(opt#>>'{}')) not between 1 and 100 or btrim(opt#>>'{}')=any(opts) then raise exception 'Invalid or repeated option'; end if;
        opts:=array_append(opts,btrim(opt#>>'{}'));
      end loop;
    end if;
    out_fields:=out_fields||jsonb_build_array(jsonb_build_object('key',k,'type',t,'label',label,'required',req,'unique',uniq,'options',to_jsonb(opts)));
  end loop;
  return out_fields;
end; $$;

create or replace function public.gp_reg_configure(p_event uuid,p_open boolean,p_fields jsonb,p_revision integer)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare ev public.gp_events; old_form public.gp_registration_forms; new_fields jsonb; saved public.gp_registration_forms;
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
  select * into ev from public.gp_events where id=p_event and owner_id=auth.uid() for update;
  if not found then raise exception 'Event unavailable' using errcode='42501'; end if;
  if p_open is null or p_revision is null then raise exception 'Invalid settings'; end if;
  new_fields:=public.gp_reg_validate_fields(p_fields);
  select * into old_form from public.gp_registration_forms where event_id=p_event;
  if coalesce(old_form.revision,0)<>p_revision then raise exception 'Form changed in another window. Refresh before saving.'; end if;
  if old_form.event_id is not null and old_form.fields is distinct from new_fields and exists(select 1 from public.gp_registrations where event_id=p_event) then
    raise exception 'Form fields are locked after the first registration. You can still open or close registration.';
  end if;
  insert into public.gp_registration_forms(event_id,is_open,fields,revision)
  values(p_event,p_open,new_fields,1)
  on conflict(event_id) do update set is_open=excluded.is_open,fields=excluded.fields,revision=gp_registration_forms.revision+1,updated_at=now()
  returning * into saved;
  return to_jsonb(saved);
end; $$;

-- Public metadata only; no owner identity, gate code, other attendees or pass tokens.
create or replace function public.gp_reg_form(p_event uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('event',jsonb_build_object('id',e.id,'name',e.name,'club',e.club,'venue',e.venue,'starts_at',e.starts_at,'ends_at',e.ends_at),
    'fields',f.fields,'revision',f.revision)
  from public.gp_events e join public.gp_registration_forms f on f.event_id=e.id
  where e.id=p_event and f.is_open and e.lifecycle_mode='published' and (e.ends_at is null or e.ends_at>now());
$$;

-- Receipt secrets are 192-bit random hex generated by the attendee browser.
-- Store only a SHA-256 hash; a retry with the same receipt is idempotent.
create or replace function public.gp_reg_submit(p_event uuid,p_revision integer,p_name text,p_answers jsonb,p_receipt text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare ev public.gp_events; form public.gp_registration_forms; f jsonb; k text; t text; v text; norm text; cleaned jsonb:='{}'; unique_values jsonb:='{}'; contact_email text:=''; contact_phone text:=''; receipt text; reg_id uuid; old_status text;
begin
  if p_receipt is null or p_receipt !~ '^[0-9a-f]{48}$' then raise exception 'Invalid receipt'; end if;
  receipt:=encode(extensions.digest(p_receipt,'sha256'),'hex');
  select * into ev from public.gp_events where id=p_event for update;
  if not found then raise exception 'Registration unavailable'; end if;
  select id,status into reg_id,old_status from public.gp_registrations where receipt_hash=receipt and event_id=p_event;
  if found then return jsonb_build_object('status',old_status); end if;
  select * into form from public.gp_registration_forms where event_id=p_event;
  if not found or not form.is_open or ev.lifecycle_mode<>'published' or (ev.ends_at is not null and ev.ends_at<=now()) then raise exception 'Registration is closed'; end if;
  if form.revision is distinct from p_revision then raise exception 'Form updated. Reload before submitting.'; end if;
  if char_length(btrim(coalesce(p_name,''))) not between 1 and 120 then raise exception 'Enter a valid full name'; end if;
  if jsonb_typeof(p_answers) is distinct from 'object' or octet_length(p_answers::text)>32000 then raise exception 'Invalid registration answers'; end if;
  if exists(select 1 from jsonb_object_keys(p_answers) as a(key) where not exists(select 1 from jsonb_array_elements(form.fields) as b(field) where b.field->>'key'=a.key)) then raise exception 'Unknown form field'; end if;
  for f in select value from jsonb_array_elements(form.fields) loop
    k:=f->>'key'; t:=f->>'type';
    if p_answers ? k and jsonb_typeof(p_answers->k) is distinct from 'string' then raise exception 'Invalid answer type'; end if;
    v:=btrim(coalesce(p_answers->>k,''));
    if v='' then
      if (f->>'required')::boolean then raise exception 'Complete all required fields'; end if;
      cleaned:=cleaned||jsonb_build_object(k,''); continue;
    end if;
    if char_length(v)>(case when t='textarea' then 1000 else 160 end) then raise exception 'Answer too long'; end if;
    norm:=lower(regexp_replace(v,'[[:space:]]+',' ','g'));
    if t='email' then
      if v !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Invalid email address'; end if;
      norm:=lower(v); if contact_email='' then contact_email:=v; end if;
    elsif t='phone' then
      if v !~ '^\+?[0-9() .-]+$' then raise exception 'Invalid phone number'; end if;
      norm:=regexp_replace(v,'[^0-9]','','g');
      if char_length(norm) not between 7 and 15 then raise exception 'Invalid phone number'; end if;
      if (f->>'unique')::boolean and (v !~ '^\+[1-9]' or norm !~ '^[1-9][0-9]{6,14}$') then raise exception 'Unique phone fields require international format with +country code'; end if;
      if contact_phone='' then contact_phone:=v; end if;
    elsif t='number' then
      if v !~ '^-?[0-9]{1,15}(\.[0-9]{1,10})?$' then raise exception 'Invalid number'; end if;
      norm:=trim_scale(v::numeric)::text;
    elsif t='select' then
      if not exists(select 1 from jsonb_array_elements_text(f->'options') as o(value) where o.value=v) then raise exception 'Choose a valid option'; end if;
    end if;
    cleaned:=cleaned||jsonb_build_object(k,v);
    if (f->>'unique')::boolean then unique_values:=unique_values||jsonb_build_object(k,norm); end if;
  end loop;
  -- A bounded public queue limits accidental runaway submissions; pending requests do not reserve seats.
  if (select count(*) from public.gp_registrations where event_id=p_event)>=50000 then raise exception 'Registration queue is full'; end if;
  insert into public.gp_registrations(event_id,receipt_hash,name,answers,contact)
  values(p_event,receipt,btrim(p_name),cleaned,coalesce(nullif(contact_email,''),contact_phone,'')) returning id into reg_id;
  insert into public.gp_registration_unique(event_id,field_key,normalized,registration_id)
  select p_event,key,value,reg_id from jsonb_each_text(unique_values);
  return jsonb_build_object('status','pending');
exception when unique_violation then
  -- No raw constraint detail or attendee data is exposed to anonymous clients.
  raise exception 'A unique registration value is already registered. Contact the organiser if needed.' using errcode='23505';
end; $$;

create or replace function public.gp_reg_status(p_receipt text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('status',r.status,'event_name',e.name,'pass_token',case when r.status='approved' then p.token else null end)
  from public.gp_registrations r join public.gp_events e on e.id=r.event_id
  left join public.gp_passes p on p.id=r.pass_id and p.event_id=r.event_id
  where p_receipt ~ '^[0-9a-f]{48}$' and r.receipt_hash=encode(extensions.digest(p_receipt,'sha256'),'hex');
$$;

-- Approval and pass creation are one transaction. Lock event before registration.
create or replace function public.gp_reg_review(p_event uuid,p_registration uuid,p_decision text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare ev public.gp_events; r public.gp_registrations; new_pass uuid;
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approved','rejected') then raise exception 'Invalid decision'; end if;
  select * into ev from public.gp_events where id=p_event and owner_id=auth.uid() for update;
  if not found then raise exception 'Event unavailable' using errcode='42501'; end if;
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

revoke all on function public.gp_reg_validate_fields(jsonb),public.gp_reg_configure(uuid,boolean,jsonb,integer),public.gp_reg_form(uuid),public.gp_reg_submit(uuid,integer,text,jsonb,text),public.gp_reg_status(text),public.gp_reg_review(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.gp_reg_form(uuid),public.gp_reg_submit(uuid,integer,text,jsonb,text),public.gp_reg_status(text) to anon,authenticated;
grant execute on function public.gp_reg_configure(uuid,boolean,jsonb,integer),public.gp_reg_review(uuid,uuid,text) to authenticated;
do $realtime$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables)
     and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='gp_registrations') then
    alter publication supabase_realtime add table public.gp_registrations;
  end if;
end;
$realtime$;
notify pgrst,'reload schema';
commit;

-- Apply AFTER 20261210_public_registration.sql during a quiet period.
-- Preserve existing applications, answers, passes and receipts.
begin;
lock table public.gp_events in access exclusive mode;
create table if not exists public.gp_registration_form_versions (
  event_id uuid not null references public.gp_events(id) on delete cascade,
  revision integer not null,
  fields jsonb not null,
  created_at timestamptz not null default now(),
  primary key(event_id,revision)
);
alter table public.gp_registration_form_versions enable row level security;
revoke all on public.gp_registration_form_versions from public,anon,authenticated;
grant select on public.gp_registration_form_versions to authenticated;
drop policy if exists gp_registration_versions_owner on public.gp_registration_form_versions;
create policy gp_registration_versions_owner on public.gp_registration_form_versions for select to authenticated
using (exists(select 1 from public.gp_events e where e.id=gp_registration_form_versions.event_id and e.owner_id=(select auth.uid())));
-- Existing definitions were locked after the first submission, so the current revision is the legacy baseline.
insert into public.gp_registration_form_versions(event_id,revision,fields,created_at)
select event_id,revision,fields,updated_at from public.gp_registration_forms
on conflict(event_id,revision) do nothing;
alter table public.gp_registrations add column if not exists form_revision integer;
update public.gp_registrations r set form_revision=f.revision
from public.gp_registration_forms f where r.event_id=f.event_id and r.form_revision is null;
alter table public.gp_registrations alter column form_revision set not null;

create or replace function public.gp_reg_historical_normalized(p_value text,p_type text)
returns text language plpgsql immutable set search_path='' as $$
declare v text:=btrim(p_value); norm text;
begin
  if v is null or v='' then return null; end if;
  if p_type='email' then
    if v !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Historical value is not a valid email' using errcode='22023'; end if;
    return lower(v);
  elsif p_type='phone' then
    norm:=regexp_replace(v,'[^0-9]','','g');
    if v !~ '^\+[1-9]' or v !~ '^\+?[0-9() .-]+$' or norm !~ '^[1-9][0-9]{6,14}$' then raise exception 'Historical phone requires international +country code' using errcode='22023'; end if;
    return norm;
  elsif p_type='number' then
    if v !~ '^-?[0-9]{1,15}(\.[0-9]{1,10})?$' then raise exception 'Historical value is not a valid number' using errcode='22023'; end if;
    return trim_scale(v::numeric)::text;
  end if;
  return lower(regexp_replace(v,'[[:space:]]+',' ','g'));
end; $$;
revoke all on function public.gp_reg_historical_normalized(text,text) from public,anon,authenticated;

create or replace function public.gp_reg_configure(p_event uuid,p_open boolean,p_fields jsonb,p_revision integer)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare ev public.gp_events; old_form public.gp_registration_forms; new_fields jsonb; saved public.gp_registration_forms; f jsonb; k text; t text;
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
  select * into ev from public.gp_events where id=p_event and owner_id=auth.uid() for update;
  if not found then raise exception 'Event unavailable' using errcode='42501'; end if;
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

create or replace function public.gp_reg_submit(p_event uuid,p_revision integer,p_name text,p_answers jsonb,p_receipt text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare ev public.gp_events; form public.gp_registration_forms; f jsonb; k text; t text; v text; norm text; cleaned jsonb:='{}'; unique_values jsonb:='{}'; contact_email text:=''; contact_phone text:=''; receipt text; reg_id uuid; old_status text;
begin
  if p_receipt is null or p_receipt !~ '^[0-9a-f]{48}$' then raise exception 'Invalid receipt'; end if;
  receipt:=encode(extensions.digest(p_receipt,'sha256'),'hex');
  select * into ev from public.gp_events where id=p_event for update;
  if not found then raise exception 'Registration unavailable'; end if;
  select id,status into reg_id,old_status from public.gp_registrations where receipt_hash=receipt and event_id=p_event;
  if found then return jsonb_build_object('status',old_status); end if;
  select * into form from public.gp_registration_forms where event_id=p_event;
  if not found or not form.is_open or ev.lifecycle_mode<>'published' or (ev.ends_at is not null and ev.ends_at<=now()) then raise exception 'Registration is closed'; end if;
  if form.revision is distinct from p_revision then raise exception 'Form updated. Reload before submitting.'; end if;
  if char_length(btrim(coalesce(p_name,''))) not between 1 and 120 then raise exception 'Enter a valid full name'; end if;
  if jsonb_typeof(p_answers) is distinct from 'object' or octet_length(p_answers::text)>32000 then raise exception 'Invalid registration answers'; end if;
  if exists(select 1 from jsonb_object_keys(p_answers) as a(key) where not exists(select 1 from jsonb_array_elements(form.fields) as b(field) where b.field->>'key'=a.key)) then raise exception 'Unknown form field'; end if;
  for f in select value from jsonb_array_elements(form.fields) loop
    k:=f->>'key'; t:=f->>'type';
    if p_answers ? k and jsonb_typeof(p_answers->k) is distinct from 'string' then raise exception 'Invalid answer type'; end if;
    v:=btrim(coalesce(p_answers->>k,''));
    if v='' then
      if (f->>'required')::boolean then raise exception 'Complete all required fields'; end if;
      cleaned:=cleaned||jsonb_build_object(k,''); continue;
    end if;
    if char_length(v)>(case when t='textarea' then 1000 else 160 end) then raise exception 'Answer too long'; end if;
    norm:=lower(regexp_replace(v,'[[:space:]]+',' ','g'));
    if t='email' then
      if v !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Invalid email address'; end if;
      norm:=lower(v); if contact_email='' then contact_email:=v; end if;
    elsif t='phone' then
      if v !~ '^\+?[0-9() .-]+$' then raise exception 'Invalid phone number'; end if;
      norm:=regexp_replace(v,'[^0-9]','','g');
      if char_length(norm) not between 7 and 15 then raise exception 'Invalid phone number'; end if;
      if (f->>'unique')::boolean and (v !~ '^\+[1-9]' or norm !~ '^[1-9][0-9]{6,14}$') then raise exception 'Unique phone fields require international format with +country code'; end if;
      if contact_phone='' then contact_phone:=v; end if;
    elsif t='number' then
      if v !~ '^-?[0-9]{1,15}(\.[0-9]{1,10})?$' then raise exception 'Invalid number'; end if;
      norm:=trim_scale(v::numeric)::text;
    elsif t='select' then
      if not exists(select 1 from jsonb_array_elements_text(f->'options') as o(value) where o.value=v) then raise exception 'Choose a valid option'; end if;
    end if;
    cleaned:=cleaned||jsonb_build_object(k,v);
    if (f->>'unique')::boolean then unique_values:=unique_values||jsonb_build_object(k,norm); end if;
  end loop;
  -- A bounded public queue limits accidental runaway submissions; pending requests do not reserve seats.
  if (select count(*) from public.gp_registrations where event_id=p_event)>=50000 then raise exception 'Registration queue is full'; end if;
  insert into public.gp_registrations(event_id,receipt_hash,name,answers,contact,form_revision)
  values(p_event,receipt,btrim(p_name),cleaned,coalesce(nullif(contact_email,''),contact_phone,''),form.revision) returning id into reg_id;
  insert into public.gp_registration_unique(event_id,field_key,normalized,registration_id)
  select p_event,key,value,reg_id from jsonb_each_text(unique_values);
  return jsonb_build_object('status','pending');
exception when unique_violation then
  -- No raw constraint detail or attendee data is exposed to anonymous clients.
  raise exception 'A unique registration value is already registered. Contact the organiser if needed.' using errcode='23505';
end; $$;

revoke all on function public.gp_reg_configure(uuid,boolean,jsonb,integer),public.gp_reg_submit(uuid,integer,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.gp_reg_configure(uuid,boolean,jsonb,integer) to authenticated;
grant execute on function public.gp_reg_submit(uuid,integer,text,jsonb,text) to anon,authenticated;
notify pgrst,'reload schema';
commit;

-- Apply after 20261210_registration_field_updates.sql (and sessions/capacity).
-- Event-level collaboration; no ownership transfers or changes to attendee records.
begin;
create table if not exists public.gp_event_members (
  event_id uuid not null references public.gp_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key(event_id,user_id)
);
create index if not exists gp_event_members_user_idx on public.gp_event_members(user_id,event_id);
create table if not exists public.gp_event_invites (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.gp_events(id) on delete cascade,
  email text not null check (length(email) between 3 and 254),
  status text not null default 'pending' check(status in ('pending','accepted','declined','revoked')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '7 days',
  accepted_by uuid references auth.users(id) on delete set null,
  unique(event_id,email)
);
create index if not exists gp_event_invites_email_idx on public.gp_event_invites(email,status);
alter table public.gp_event_members enable row level security;
alter table public.gp_event_invites enable row level security;
revoke all on public.gp_event_members,public.gp_event_invites from public,anon,authenticated;

-- This helper deliberately derives the caller from auth.uid(), never a supplied user ID.
create or replace function public.gp_team_can_manage(p_event uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists(
    select 1 from public.gp_events e where e.id=p_event
    and (e.owner_id=auth.uid() or exists(select 1 from public.gp_event_members m where m.event_id=e.id and m.user_id=auth.uid()))
  );
$$;
revoke all on function public.gp_team_can_manage(uuid) from public,anon,authenticated;
grant execute on function public.gp_team_can_manage(uuid) to authenticated;

-- Owner-only event creation/deletion and gate rotation are left intact.
drop policy if exists gp_events_owner_select on public.gp_events;
create policy gp_events_owner_select on public.gp_events for select to authenticated using(owner_id = (select auth.uid()) or public.gp_team_can_manage(id));
drop policy if exists gp_events_owner_update on public.gp_events;
create policy gp_events_owner_update on public.gp_events for update to authenticated using(public.gp_team_can_manage(id)) with check(public.gp_team_can_manage(id));
drop policy if exists gp_passes_owner_all on public.gp_passes;
create policy gp_passes_owner_all on public.gp_passes for all to authenticated using(public.gp_team_can_manage(event_id)) with check(public.gp_team_can_manage(event_id));
drop policy if exists gp_scans_owner_select on public.gp_scans;
create policy gp_scans_owner_select on public.gp_scans for select to authenticated using(public.gp_team_can_manage(event_id));
-- Scan deletion remains owner-only.
drop policy if exists gp_sessions_owner on public.gp_sessions;
create policy gp_sessions_owner on public.gp_sessions for all to authenticated using(public.gp_team_can_manage(event_id)) with check(public.gp_team_can_manage(event_id));
drop policy if exists gp_registration_forms_owner on public.gp_registration_forms;
create policy gp_registration_forms_owner on public.gp_registration_forms for select to authenticated using(public.gp_team_can_manage(event_id));
drop policy if exists gp_registrations_owner on public.gp_registrations;
create policy gp_registrations_owner on public.gp_registrations for select to authenticated using(public.gp_team_can_manage(event_id));
drop policy if exists gp_registration_versions_owner on public.gp_registration_form_versions;
create policy gp_registration_versions_owner on public.gp_registration_form_versions for select to authenticated using(public.gp_team_can_manage(event_id));

create or replace function public.gp_team_list(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare ev public.gp_events;
begin
  select * into ev from public.gp_events where id=p_event;
  if not found or not public.gp_team_can_manage(p_event) then raise exception 'Event unavailable' using errcode='42501'; end if;
  return jsonb_build_object('event_name',ev.name,'role',case when ev.owner_id=auth.uid() then 'owner' else 'co-organiser' end,
    'members',coalesce((select jsonb_agg(x order by x->>'role' desc,x->>'email') from (
      select jsonb_build_object('user_id',u.id,'email',u.email,'role','owner','joined_at',null) x from auth.users u where u.id=ev.owner_id
      union all select jsonb_build_object('user_id',u.id,'email',u.email,'role','co-organiser','joined_at',m.joined_at) from public.gp_event_members m join auth.users u on u.id=m.user_id where m.event_id=p_event
    ) q),'[]'::jsonb),
    'invites',case when ev.owner_id=auth.uid() then coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'email',i.email,'expires_at',i.expires_at,'created_at',i.created_at) order by i.created_at desc) from public.gp_event_invites i where i.event_id=p_event and i.status='pending' and i.expires_at>now()),'[]'::jsonb) else '[]'::jsonb end);
end; $$;

create or replace function public.gp_team_invite(p_event uuid,p_email text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare ev public.gp_events; addr text:=lower(btrim(p_email)); invitation public.gp_event_invites;
begin
  select * into ev from public.gp_events where id=p_event and owner_id=auth.uid() for update;
  if not found then raise exception 'Only the event owner can invite organisers' using errcode='42501'; end if;
  if addr is null or length(addr)>254 or addr !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Enter a valid email address'; end if;
  if exists(select 1 from auth.users u where u.id=ev.owner_id and lower(u.email)=addr) or exists(select 1 from public.gp_event_members m join auth.users u on u.id=m.user_id where m.event_id=p_event and lower(u.email)=addr) then raise exception 'This account already belongs to the event team'; end if;
  if (select count(*) from public.gp_event_members where event_id=p_event)+(select count(*) from public.gp_event_invites where event_id=p_event and status='pending' and expires_at>now() and email<>addr)>=100 then raise exception 'Team limit reached (100 co-organisers and pending invitations combined)'; end if;
  insert into public.gp_event_invites(event_id,email,status) values(p_event,addr,'pending')
  on conflict(event_id,email) do update set status='pending',created_at=now(),expires_at=now()+interval '7 days',accepted_by=null
  returning * into invitation;
  return jsonb_build_object('id',invitation.id,'email',invitation.email,'expires_at',invitation.expires_at);
end; $$;

create or replace function public.gp_team_inbox()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare addr text;
begin
  select lower(btrim(email)) into addr from auth.users where id=auth.uid() and email_confirmed_at is not null;
  if addr is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'event_id',e.id,'event_name',e.name,'owner_email',u.email,'expires_at',i.expires_at) order by i.created_at desc)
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
    insert into public.gp_event_members(event_id,user_id) values(target,auth.uid()) on conflict do nothing;
    update public.gp_event_invites set status='accepted',accepted_by=auth.uid() where id=p_invite;
  else
    update public.gp_event_invites set status='declined' where id=p_invite;
  end if;
  return jsonb_build_object('event_id',target,'status',case when p_accept then 'accepted' else 'declined' end);
end; $$;

create or replace function public.gp_team_cancel_invite(p_event uuid,p_invite uuid)
returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
  perform 1 from public.gp_events where id=p_event and owner_id=auth.uid() for update;
  if not found then raise exception 'Only the owner can cancel invitations' using errcode='42501'; end if;
  update public.gp_event_invites set status='revoked' where id=p_invite and event_id=p_event and status='pending';
  if not found then raise exception 'Invitation unavailable'; end if;
  return true;
end; $$;

create or replace function public.gp_team_remove(p_event uuid,p_user uuid)
returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
  perform 1 from public.gp_events where id=p_event and owner_id=auth.uid() for update;
  if not found then raise exception 'Only the owner can remove organisers' using errcode='42501'; end if;
  delete from public.gp_event_members where event_id=p_event and user_id=p_user;
  if not found then raise exception 'Co-organiser unavailable'; end if;
  update public.gp_event_invites set status='revoked' where event_id=p_event and accepted_by=p_user and status='accepted';
  -- Gate access uses a shared bearer code: invalidate the removed member's previous code.
  update public.gp_events set gate_code=public.gp_new_code() where id=p_event;
  return true;
end; $$;

revoke all on function public.gp_team_list(uuid),public.gp_team_invite(uuid,text),public.gp_team_inbox(),public.gp_team_respond(uuid,boolean),public.gp_team_cancel_invite(uuid,uuid),public.gp_team_remove(uuid,uuid) from public,anon,authenticated;
grant execute on function public.gp_team_list(uuid),public.gp_team_invite(uuid,text),public.gp_team_inbox(),public.gp_team_respond(uuid,boolean),public.gp_team_cancel_invite(uuid,uuid),public.gp_team_remove(uuid,uuid) to authenticated;

-- Keep the latest validation, capacity and registration logic; expand only authorised callers.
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
    where e.id=new.event_id and (auth.uid() is null or public.gp_team_can_manage(e.id))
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
    where e.id=new.event_id and (auth.uid() is null or public.gp_team_can_manage(e.id))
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
  select * into ev from public.gp_events where id=p_event and public.gp_team_can_manage(p_event) for update;
  if not found or not public.gp_team_can_manage(p_event) then raise exception 'Event unavailable' using errcode='42501'; end if;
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
  select * into ev from public.gp_events where id=p_event and public.gp_team_can_manage(p_event) for update;
  if not found or not public.gp_team_can_manage(p_event) then raise exception 'Event unavailable' using errcode='42501'; end if;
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
revoke all on function public.gp_capacity_guard(),public.gp_session_schedule_guard() from public,anon,authenticated;
revoke all on function public.gp_reg_configure(uuid,boolean,jsonb,integer),public.gp_reg_review(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.gp_reg_configure(uuid,boolean,jsonb,integer),public.gp_reg_review(uuid,uuid,text) to authenticated;
notify pgrst,'reload schema';
commit;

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
-- Direct owner check is required for INSERT ... RETURNING on a new event.
create policy gp_events_owner_select on public.gp_events for select to authenticated using(owner_id = (select auth.uid()) or public.gp_team_permission(id,'read'));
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

-- Apply after 20261215_event_creation_rls_fix.sql. Free by default.
begin;
alter table public.gp_registration_forms add column if not exists fee_paise integer not null default 0 check (fee_paise=0 or fee_paise between 100 and 10000000);
alter table public.gp_registrations add column if not exists fee_paise integer not null default 0 check (fee_paise=0 or fee_paise between 100 and 10000000);
alter table public.gp_registrations add column if not exists payment_status text not null default 'free' check (payment_status in ('free','pending','paid'));
alter table public.gp_registrations add column if not exists paid_at timestamptz;
alter table public.gp_registrations add column if not exists cashfree_payment_id text;
create unique index if not exists gp_cashfree_payment_unique on public.gp_registrations(cashfree_payment_id) where cashfree_payment_id is not null;
create index if not exists gp_reg_reserved_idx on public.gp_registrations(event_id) where status='approved' and payment_status='pending';

-- Price changes invalidate stale forms, but never change submitted amounts.
create or replace function public.gp_reg_fee_set(p_event uuid,p_fee_paise integer,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare f public.gp_registration_forms;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  perform 1 from public.gp_events where id=p_event and owner_id=auth.uid() for update;
  if not found then raise exception 'Only the event owner can change registration pricing' using errcode='42501'; end if;
  if p_fee_paise is null or (p_fee_paise<>0 and p_fee_paise not between 100 and 10000000) then raise exception 'Enter zero or an amount between INR 1 and 100000'; end if;
  select * into f from public.gp_registration_forms where event_id=p_event for update;
  if not found then raise exception 'Save the registration form before setting its price'; end if;
  if p_revision is distinct from f.revision then raise exception 'Form changed. Refresh before saving.'; end if;
  if f.fee_paise=p_fee_paise then return to_jsonb(f); end if;
  update public.gp_registration_forms set fee_paise=p_fee_paise,revision=revision+1,updated_at=now() where event_id=p_event returning * into f;
  insert into public.gp_registration_form_versions(event_id,revision,fields) values(p_event,f.revision,f.fields);
  return to_jsonb(f);
end; $$;
create or replace function public.gp_reg_price_snapshot()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  select fee_paise into new.fee_paise from public.gp_registration_forms where event_id=new.event_id;
  if not found then raise exception 'Registration form unavailable'; end if;
  new.payment_status:=case when new.fee_paise=0 then 'free' else 'pending' end;
  return new;
end; $$;
drop trigger if exists gp_reg_price_snapshot on public.gp_registrations;
create trigger gp_reg_price_snapshot before insert on public.gp_registrations for each row execute function public.gp_reg_price_snapshot();

create or replace function public.gp_reg_form(p_event uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('event',jsonb_build_object('id',e.id,'name',e.name,'club',e.club,'venue',e.venue,'starts_at',e.starts_at,'ends_at',e.ends_at,'fee_paise',f.fee_paise),
    'fields',f.fields,'revision',f.revision)
  from public.gp_events e join public.gp_registration_forms f on f.event_id=e.id
  where e.id=p_event and f.is_open and e.lifecycle_mode='published' and (e.ends_at is null or e.ends_at>now());
$$;
create or replace function public.gp_reg_status(p_receipt text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('status',r.status,'event_name',e.name,'fee_paise',r.fee_paise,'payment_status',r.payment_status,
    'pass_token',case when r.status='approved' and r.payment_status in ('free','paid') then p.token else null end)
  from public.gp_registrations r join public.gp_events e on e.id=r.event_id
  left join public.gp_passes p on p.id=r.pass_id and p.event_id=r.event_id
  where p_receipt ~ '^[0-9a-f]{48}$' and r.receipt_hash=encode(extensions.digest(p_receipt,'sha256'),'hex');
$$;

-- Approved unpaid applications reserve seats. Manual/CSV passes consume only remaining seats.
create or replace function public.gp_capacity_guard()
returns trigger language plpgsql volatile security definer set search_path='' as $$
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
    select (select count(*) from public.gp_passes where event_id=new.event_id)
      +(select count(*) from public.gp_registrations where event_id=new.event_id and status='approved' and payment_status='pending') into v_count;
    if v_count>=v_limit then raise exception 'Event capacity reached (including reserved seats)' using errcode='23514'; end if;
  end if;
  return new;
end; $$;
create or replace function public.gp_event_limits_guard()
returns trigger language plpgsql volatile security definer set search_path='' as $$
begin
  if new.max_attendees is distinct from old.max_attendees and new.max_attendees is not null then
    if (select count(*) from public.gp_passes where event_id=old.id)+(select count(*) from public.gp_registrations where event_id=old.id and status='approved' and payment_status='pending')>new.max_attendees then
      raise exception 'Capacity cannot be lower than issued passes and reserved seats' using errcode='23514';
    end if;
  end if;
  if new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at then
    if exists(select 1 from public.gp_sessions s where s.event_id=old.id and (s.starts_at<new.starts_at or (new.ends_at is not null and s.ends_at>new.ends_at))) then
      raise exception 'Adjust existing sessions before changing the event schedule' using errcode='23514';
    end if;
  end if;
  return new;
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
  if r.status=p_decision then return jsonb_build_object('status',r.status,'pass_id',r.pass_id,'payment_status',r.payment_status); end if;
  if r.status<>'pending' then raise exception 'Registration has already been reviewed'; end if;
  if p_decision='approved' then
    if ev.lifecycle_mode<>'published' or (ev.ends_at is not null and ev.ends_at<=now()) then raise exception 'Publish an active event before approving registrations'; end if;
    if ev.max_attendees is not null and (select count(*) from public.gp_passes where event_id=p_event)+(select count(*) from public.gp_registrations where event_id=p_event and status='approved' and payment_status='pending')>=ev.max_attendees then
      raise exception 'Event capacity reached (including reserved seats)' using errcode='23514';
    end if;
    if r.fee_paise=0 then
      insert into public.gp_passes(event_id,name,contact,tier) values(p_event,r.name,r.contact,'Standard') returning id into new_pass;
    end if;
  end if;
  update public.gp_registrations set status=p_decision,pass_id=new_pass,reviewed_at=now(),reviewed_by=auth.uid() where id=r.id;
  return jsonb_build_object('status',p_decision,'pass_id',new_pass,'payment_status',r.payment_status);
end; $$;

-- Only the trusted Edge Function can inspect checkout context or confirm a payment.
create or replace function public.gp_payment_context(p_receipt text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',r.id,'fee_paise',r.fee_paise,'payment_status',r.payment_status,
    'can_checkout',e.lifecycle_mode='published' and (e.ends_at is null or e.ends_at>now()))
  from public.gp_registrations r join public.gp_events e on e.id=r.event_id
  where p_receipt ~ '^[0-9a-f]{48}$' and r.receipt_hash=encode(extensions.digest(p_receipt,'sha256'),'hex')
    and r.status='approved' and r.fee_paise>0;
$$;
create or replace function public.gp_payment_complete(p_registration uuid,p_fee_paise integer,p_payment_id text)
returns uuid language plpgsql volatile security definer set search_path='' as $$
declare r public.gp_registrations; eid uuid; new_pass uuid;
begin
  if p_payment_id is null or p_payment_id !~ '^[0-9]{1,40}$' then raise exception 'Invalid payment reference'; end if;
  select event_id into eid from public.gp_registrations where id=p_registration;
  if not found then raise exception 'Registration unavailable'; end if;
  perform 1 from public.gp_events where id=eid for update;
  if not found then raise exception 'Event unavailable'; end if;
  select * into r from public.gp_registrations where id=p_registration and event_id=eid for update;
  if not found or r.status<>'approved' or r.fee_paise<=0 or p_fee_paise is distinct from r.fee_paise then raise exception 'Payment does not match approved registration'; end if;
  if r.payment_status='paid' then
    if r.cashfree_payment_id is distinct from p_payment_id then raise exception 'Conflicting payment reference'; end if;
    return r.pass_id;
  end if;
  if r.payment_status<>'pending' or r.pass_id is not null then raise exception 'Invalid payment state'; end if;
  -- Consume the reserved seat before inserting the pass, in this same transaction.
  update public.gp_registrations set payment_status='paid',paid_at=now(),cashfree_payment_id=p_payment_id where id=r.id;
  insert into public.gp_passes(event_id,name,contact,tier) values(eid,r.name,r.contact,'Standard') returning id into new_pass;
  update public.gp_registrations set pass_id=new_pass where id=r.id;
  return new_pass;
end; $$;

-- Prevent accidental erasure of approved payment obligations and paid credentials.
create or replace function public.gp_payment_delete_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='gp_events' then
    if exists(select 1 from public.gp_registrations where event_id=old.id and status='approved' and fee_paise>0) then
      raise exception 'Payment records exist. Archive this event instead of deleting it.';
    end if;
  elsif exists(select 1 from public.gp_registrations where pass_id=old.id and payment_status='paid') then
    raise exception 'Paid passes cannot be deleted until a refund workflow is available.';
  end if;
  return old;
end; $$;
drop trigger if exists gp_payment_event_delete on public.gp_events;
create trigger gp_payment_event_delete before delete on public.gp_events for each row execute function public.gp_payment_delete_guard();
drop trigger if exists gp_payment_pass_delete on public.gp_passes;
create trigger gp_payment_pass_delete before delete on public.gp_passes for each row execute function public.gp_payment_delete_guard();

revoke all on function public.gp_reg_fee_set(uuid,integer,integer),public.gp_reg_price_snapshot(),public.gp_payment_context(text),public.gp_payment_complete(uuid,integer,text),public.gp_payment_delete_guard() from public,anon,authenticated;
grant execute on function public.gp_reg_fee_set(uuid,integer,integer) to authenticated;
grant execute on function public.gp_payment_context(text),public.gp_payment_complete(uuid,integer,text) to service_role;

-- Organiser-only gross payment and reservation metrics.
create or replace function public.gp_reg_payment_summary(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not public.gp_team_permission(p_event,'registrations') then raise exception 'Event unavailable' using errcode='42501'; end if;
  return (select jsonb_build_object(
    'paid_count',count(*) filter(where payment_status='paid'),
    'paid_paise',coalesce(sum(fee_paise) filter(where payment_status='paid'),0),
    'reserved_count',count(*) filter(where status='approved' and payment_status='pending'),
    'outstanding_paise',coalesce(sum(fee_paise) filter(where status='approved' and payment_status='pending'),0),
    'free_approved',count(*) filter(where status='approved' and payment_status='free')
  ) from public.gp_registrations where event_id=p_event);
end; $$;
revoke all on function public.gp_reg_payment_summary(uuid) from public,anon,authenticated;
grant execute on function public.gp_reg_payment_summary(uuid) to authenticated;
notify pgrst,'reload schema';
commit;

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


-- Public registration approval mode (also tracked in migrations/20261231_registration_approval_mode.sql).
-- EntryGo per-event public registration approval mode.
-- Manual remains the default for existing and newly created registration forms.
begin;

alter table public.gp_registration_forms
  add column if not exists approval_mode text not null default 'manual';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'gp_registration_forms_approval_mode_check'
      and conrelid = 'public.gp_registration_forms'::regclass
  ) then
    alter table public.gp_registration_forms
      add constraint gp_registration_forms_approval_mode_check
      check (approval_mode in ('manual', 'automatic'));
  end if;
end;
$$;

comment on column public.gp_registration_forms.approval_mode is
  'Handling for new public applications: manual review or immediate automatic approval. Existing applications are never changed.';

create or replace function public.gp_reg_approval_mode_set(p_event uuid,p_mode text,p_revision integer)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare ev public.gp_events; f public.gp_registration_forms;
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
  if p_mode is null or p_mode not in ('manual','automatic') or p_revision is null then raise exception 'Invalid approval settings'; end if;
  select * into ev from public.gp_events where id=p_event and public.gp_team_permission(p_event,'registrations') for update;
  if not found then raise exception 'Event unavailable' using errcode='42501'; end if;
  select * into f from public.gp_registration_forms where event_id=p_event for update;
  if not found then raise exception 'Save the registration form before changing approval settings'; end if;
  if f.revision is distinct from p_revision then raise exception 'Registration settings changed in another window. Refresh before saving.'; end if;
  if f.approval_mode=p_mode then return to_jsonb(f); end if;
  update public.gp_registration_forms set approval_mode=p_mode,revision=revision+1,updated_at=now()
  where event_id=p_event returning * into f;
  insert into public.gp_registration_form_versions(event_id,revision,fields) values(p_event,f.revision,f.fields);
  return to_jsonb(f);
end; $$;

create or replace function public.gp_reg_form(p_event uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'event',jsonb_build_object('id',e.id,'name',e.name,'club',e.club,'venue',e.venue,'starts_at',e.starts_at,'ends_at',e.ends_at,'fee_paise',f.fee_paise),
    'fields',f.fields,'revision',f.revision,'approval_mode',f.approval_mode,
    'pass_types',(select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'description',t.description,'color',t.color) order by t.sort_order,t.name),'[]'::jsonb)
      from public.gp_pass_types t
      where t.event_id=e.id and t.is_active and (
        t.capacity is null or
        (select count(*) from public.gp_passes p where p.event_id=e.id and p.tier=t.name)
        +(select count(*) from public.gp_registrations r where r.event_id=e.id and r.pass_type_id=t.id and r.status='approved' and r.payment_status='pending')<t.capacity
      ))
  )
  from public.gp_events e join public.gp_registration_forms f on f.event_id=e.id
  where e.id=p_event and f.is_open and e.lifecycle_mode='published' and (e.ends_at is null or e.ends_at>now());
$$;

create or replace function public.gp_reg_submit_typed(p_event uuid,p_revision integer,p_name text,p_answers jsonb,p_receipt text,p_pass_type uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  ev public.gp_events; chosen public.gp_pass_types; form public.gp_registration_forms;
  reg public.gp_registrations; v_receipt_hash text; new_pass uuid;
begin
  if p_receipt is null or p_receipt !~ '^[0-9a-f]{48}$' then raise exception 'Invalid receipt'; end if;
  if p_pass_type is null then raise exception 'Select an available pass type'; end if;

  select * into ev from public.gp_events where id=p_event for update;
  if not found then raise exception 'Event unavailable'; end if;
  v_receipt_hash:=encode(extensions.digest(p_receipt,'sha256'),'hex');

  -- Idempotency takes precedence over current capacity for safe retries.
  select * into reg from public.gp_registrations r
  where r.event_id=p_event and r.receipt_hash=v_receipt_hash for update;
  if found then
    if reg.pass_type_id is not null and reg.pass_type_id<>p_pass_type then raise exception 'Application already uses a different pass type'; end if;
    if reg.status='pending' and reg.pass_type_id is null then
      select * into chosen from public.gp_pass_types t where t.id=p_pass_type and t.event_id=p_event and t.is_active for share;
      if not found then raise exception 'Pass type unavailable. Refresh the form.'; end if;
      update public.gp_registrations set pass_type_id=chosen.id where id=reg.id returning * into reg;
    end if;
    return jsonb_build_object('status',reg.status,'pass_id',reg.pass_id,'payment_status',reg.payment_status);
  end if;

  select * into chosen from public.gp_pass_types t
  where t.id=p_pass_type and t.event_id=p_event and t.is_active for share;
  if not found then raise exception 'Pass type unavailable. Refresh the form.'; end if;

  if chosen.capacity is not null and (
    (select count(*) from public.gp_passes p where p.event_id=p_event and p.tier=chosen.name)
    +(select count(*) from public.gp_registrations r where r.event_id=p_event and r.pass_type_id=chosen.id and r.status='approved' and r.payment_status='pending')
  )>=chosen.capacity then raise exception 'Pass type is full'; end if;

  perform public.gp_reg_submit(p_event,p_revision,p_name,p_answers,p_receipt);
  select * into reg from public.gp_registrations r
  where r.event_id=p_event and r.receipt_hash=v_receipt_hash for update;
  if not found then raise exception 'Registration not found after submission'; end if;
  update public.gp_registrations set pass_type_id=chosen.id where id=reg.id returning * into reg;

  select * into form from public.gp_registration_forms f where f.event_id=p_event;
  if not found then raise exception 'Registration form unavailable'; end if;

  if form.approval_mode='automatic' and reg.status='pending' then
    if ev.max_attendees is not null and (
      (select count(*) from public.gp_passes p where p.event_id=p_event)
      +(select count(*) from public.gp_registrations r where r.event_id=p_event and r.status='approved' and r.payment_status='pending')
    )>=ev.max_attendees then raise exception 'Event capacity reached (including reserved seats)' using errcode='23514'; end if;

    if chosen.capacity is not null and (
      (select count(*) from public.gp_passes p where p.event_id=p_event and p.tier=chosen.name)
      +(select count(*) from public.gp_registrations r where r.event_id=p_event and r.pass_type_id=chosen.id and r.status='approved' and r.payment_status='pending')
    )>=chosen.capacity then raise exception 'Pass type is full' using errcode='23514'; end if;

    if reg.fee_paise=0 then
      insert into public.gp_passes(event_id,name,contact,tier)
      values(p_event,reg.name,reg.contact,chosen.name) returning id into new_pass;
    end if;
    update public.gp_registrations
    set status='approved',pass_id=new_pass,reviewed_at=now(),reviewed_by=null
    where id=reg.id returning * into reg;
  end if;

  return jsonb_build_object('status',reg.status,'pass_id',reg.pass_id,'payment_status',reg.payment_status);
end; $$;

revoke all on function public.gp_reg_submit(uuid,integer,text,jsonb,text) from public,anon,authenticated;
revoke all on function public.gp_reg_approval_mode_set(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.gp_reg_approval_mode_set(uuid,text,integer) to authenticated;
revoke all on function public.gp_reg_submit_typed(uuid,integer,text,jsonb,text,uuid) from public,anon,authenticated;
grant execute on function public.gp_reg_submit_typed(uuid,integer,text,jsonb,text,uuid) to anon,authenticated;
notify pgrst,'reload schema';
commit;

