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
