-- EntryGo global admin console. Apply in Supabase SQL Editor before opening admin.html.
begin;
create or replace function public.gp_is_platform_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
 select auth.uid() = '0a76d1fc-acc8-450a-8db4-ca5ac9d26162'::uuid
 and exists (
  select 1 from auth.users u where u.id = auth.uid()
  and lower(u.email) = 'admin@shahdhairyah.in'
  and u.email_confirmed_at is not null and u.deleted_at is null
 );
$$;
revoke all on function public.gp_is_platform_admin() from public,anon;
grant execute on function public.gp_is_platform_admin() to authenticated;

create table if not exists public.gp_admin_audit (
 id bigint generated always as identity primary key,
 happened_at timestamptz not null default now(),
 actor_id uuid,
 event_id uuid,
 entity text not null,
 action text not null,
 record_id text,
 summary jsonb not null default '{}'::jsonb
);
create index if not exists gp_admin_audit_time_idx on public.gp_admin_audit(happened_at desc);
create index if not exists gp_admin_audit_event_idx on public.gp_admin_audit(event_id,happened_at desc);
alter table public.gp_admin_audit enable row level security;
revoke all on public.gp_admin_audit from public,anon,authenticated;

create or replace function public.gp_admin_audit_trigger()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_row jsonb; v_event uuid; v_id text;
begin
 v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
 v_event := case when tg_table_name = 'gp_events' then (v_row->>'id')::uuid else (v_row->>'event_id')::uuid end;
 v_id := v_row->>'id';
 insert into public.gp_admin_audit(actor_id,event_id,entity,action,record_id,summary)
 values(auth.uid(),v_event,tg_table_name,tg_op,v_id,
  case when tg_table_name='gp_events' then jsonb_build_object('name',v_row->>'name')
       when tg_table_name='gp_scans' then jsonb_build_object('is_first',v_row->>'is_first')
       else '{}'::jsonb end);
 return case when tg_op='DELETE' then old else new end;
end; $$;
drop trigger if exists gp_audit_events on public.gp_events;
create trigger gp_audit_events after insert or update or delete on public.gp_events
for each row execute function public.gp_admin_audit_trigger();
drop trigger if exists gp_audit_passes on public.gp_passes;
create trigger gp_audit_passes after insert or update or delete on public.gp_passes
for each row execute function public.gp_admin_audit_trigger();
drop trigger if exists gp_audit_scans on public.gp_scans;
create trigger gp_audit_scans after insert or update or delete on public.gp_scans
for each row execute function public.gp_admin_audit_trigger();

create or replace function public.gp_admin_overview(p_search text default '', p_status text default 'all', p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
 if not public.gp_is_platform_admin() then raise exception 'Platform administrator required' using errcode='42501'; end if;
 if p_limit not between 1 and 100 or p_offset < 0 then raise exception 'Invalid pagination'; end if;
 with filtered as (
  select e.id,e.name,e.club,e.starts_at,e.created_at,e.owner_id,e.admin_id,
   coalesce(u.email,'Unknown') owner_email,
   (select count(*) from public.gp_passes p where p.event_id=e.id) passes,
   (select count(*) from public.gp_scans s where s.event_id=e.id and s.is_first) checked_in,
   (select count(*) from public.gp_scans s where s.event_id=e.id and not s.is_first) duplicate_scans
  from public.gp_events e left join auth.users u on u.id=e.owner_id
  where (length(trim(coalesce(p_search,'')))=0 or e.name ilike '%'||trim(p_search)||'%' or coalesce(u.email,'') ilike '%'||trim(p_search)||'%' or e.club ilike '%'||trim(p_search)||'%')
  and (p_status='all' or (p_status='upcoming' and e.starts_at>now()) or (p_status='past' and e.starts_at<=now()))
 ), paged as (
  select * from filtered order by starts_at desc,id limit p_limit offset p_offset
 )
 select jsonb_build_object(
  'total_events',(select count(*) from public.gp_events),
  'total_organisers',(select count(distinct owner_id) from public.gp_events),
  'total_passes',(select count(*) from public.gp_passes),
  'total_checkins',(select count(*) from public.gp_scans where is_first),
  'total_duplicates',(select count(*) from public.gp_scans where not is_first),
  'filtered_count',(select count(*) from filtered),
  'events',coalesce((select jsonb_agg(to_jsonb(paged) order by starts_at desc,id) from paged),'[]'::jsonb)
 ) into result;
 return result;
end; $$;
revoke all on function public.gp_admin_overview(text,text,integer,integer) from public,anon;
grant execute on function public.gp_admin_overview(text,text,integer,integer) to authenticated;

create or replace function public.gp_admin_attendees(p_event uuid,p_limit integer default 100,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
 if not public.gp_is_platform_admin() then raise exception 'Platform administrator required' using errcode='42501'; end if;
 if p_limit not between 1 and 100 or p_offset<0 then raise exception 'Invalid pagination'; end if;
 select jsonb_build_object('total',(select count(*) from public.gp_passes where event_id=p_event),
 'attendees',coalesce((
 select jsonb_agg(to_jsonb(t) order by t.created_at desc,t.id)
 from (select p.id,p.name,p.contact,p.tier,p.created_at,
 exists(select 1 from public.gp_scans s where s.pass_id=p.id and s.is_first) checked_in
 from public.gp_passes p where p.event_id=p_event
 order by p.created_at desc,p.id limit p_limit offset p_offset) t
 ),'[]'::jsonb)) into result;
 return result;
end; $$;
revoke all on function public.gp_admin_attendees(uuid,integer,integer) from public,anon;
grant execute on function public.gp_admin_attendees(uuid,integer,integer) to authenticated;

create or replace function public.gp_admin_activity(p_limit integer default 50,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
 if not public.gp_is_platform_admin() then raise exception 'Platform administrator required' using errcode='42501'; end if;
 if p_limit not between 1 and 100 or p_offset<0 then raise exception 'Invalid pagination'; end if;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.happened_at desc,t.id desc),'[]'::jsonb)
 into result from (
  select id,happened_at,actor_id,event_id,entity,action,record_id,summary
  from public.gp_admin_audit order by happened_at desc,id desc limit p_limit offset p_offset
 ) t;
 return result;
end; $$;
revoke all on function public.gp_admin_activity(integer,integer) from public,anon;
grant execute on function public.gp_admin_activity(integer,integer) to authenticated;
-- Capture team role assignments and removals without exposing private invitation data.
drop trigger if exists gp_audit_members on public.gp_event_members;
create trigger gp_audit_members after insert or update or delete on public.gp_event_members
for each row execute function public.gp_admin_audit_trigger();

-- Prevent clients from changing the protected admin column through table grants.
revoke insert(admin_id),update(admin_id) on public.gp_events from public,anon,authenticated;

notify pgrst,'reload schema';
commit;
