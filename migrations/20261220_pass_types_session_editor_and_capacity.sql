begin;
create or replace function public.gp_set_session_pass_types(p_event uuid,p_session uuid,p_pass_types uuid[])
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if auth.uid() is null or not public.gp_team_permission(p_event,'programme') then raise exception 'Not authorised' using errcode='42501'; end if;
 perform 1 from public.gp_sessions where id=p_session and event_id=p_event for update;
 if not found then raise exception 'Session unavailable'; end if;
 if array_length(p_pass_types,1)>100 then raise exception 'Too many pass types'; end if;
 if exists(select 1 from unnest(coalesce(p_pass_types,'{}'::uuid[])) t(id) where not exists(select 1 from public.gp_pass_types pt where pt.id=t.id and pt.event_id=p_event)) then raise exception 'Pass type belongs to a different event'; end if;
 delete from public.gp_session_pass_types where session_id=p_session and event_id=p_event;
 insert into public.gp_session_pass_types(session_id,event_id,pass_type_id)
 select p_session,p_event,x from (select distinct unnest(coalesce(p_pass_types,'{}'::uuid[])) x) q;
 get diagnostics n=row_count;return n;
end $$;
revoke all on function public.gp_set_session_pass_types(uuid,uuid,uuid[]) from public,anon;
grant execute on function public.gp_set_session_pass_types(uuid,uuid,uuid[]) to authenticated;

-- Reserve capacity for approved paid applicants and block disabled tiers with pending payments.
create or replace function public.gp_pass_type_capacity_guard() returns trigger language plpgsql set search_path='' as $$
declare cap integer; inuse bigint;
begin
 if tg_op='UPDATE' and new.is_active=false and old.is_active=true
 and exists(select 1 from public.gp_registrations where event_id=old.event_id and pass_type_id=old.id and status='approved' and payment_status='pending')
 then raise exception 'Cannot disable a pass type with approved unpaid registrations'; end if;
 if tg_op='UPDATE' and new.capacity is distinct from old.capacity and new.capacity is not null then
 select (select count(*) from public.gp_passes where event_id=old.event_id and tier=old.name)+(select count(*) from public.gp_registrations where event_id=old.event_id and pass_type_id=old.id and status='approved' and payment_status='pending') into inuse;
 if new.capacity<inuse then raise exception 'Capacity is below issued and reserved passes'; end if;
 end if;
 return new;
end $$;
drop trigger if exists gp_pass_type_capacity_guard on public.gp_pass_types;
create trigger gp_pass_type_capacity_guard before update on public.gp_pass_types for each row execute function public.gp_pass_type_capacity_guard();

do $$
declare src text; needle text; replacement text;
begin
 src:=pg_get_functiondef('public.gp_reg_review(uuid,uuid,text)'::regprocedure);
 needle:='    if r.fee_paise=0 then';
 if position(needle in src)=0 then raise exception 'Review definition changed'; end if;
 replacement:='    if r.pass_type_id is not null and exists(select 1 from public.gp_pass_types t where t.id=r.pass_type_id and t.event_id=p_event and (not t.is_active or (t.capacity is not null and (select count(*) from public.gp_passes p where p.event_id=p_event and p.tier=t.name)+(select count(*) from public.gp_registrations reserved where reserved.event_id=p_event and reserved.pass_type_id=t.id and reserved.status=''approved'' and reserved.payment_status=''pending'')>=t.capacity))) then raise exception ''Selected pass type is full or inactive''; end if;'||chr(10)||needle;
 execute replace(src,needle,replacement);
end $$;
commit;