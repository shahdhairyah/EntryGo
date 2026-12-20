begin;
-- Match the actual 48-character type limit; never truncate the admission label.
do $$
declare src text;
begin
 select pg_get_functiondef('public.gp_admit(uuid,uuid,text,text,text,text)'::regprocedure) into src;
 if position('left(coalesce(nullif(btrim(p_tier), ''''), ''Standard''), 40)' in src)=0 then
 raise exception 'Admission tier normalization has changed'; end if;
 execute replace(src,'left(coalesce(nullif(btrim(p_tier), ''''), ''Standard''), 40)',
 'left(coalesce(nullif(btrim(p_tier), ''''), ''Standard''), 48)');
end $$;

-- Count approved unpaid reservations when directly issuing a pass.
create or replace function public.gp_validate_pass_tier() returns trigger language plpgsql set search_path='' as $$
declare allowed public.gp_pass_types; used_total bigint;
begin
 if tg_op='UPDATE' and new.tier is not distinct from old.tier and new.event_id is not distinct from old.event_id then return new; end if;
 select * into allowed from public.gp_pass_types where event_id=new.event_id and name=coalesce(nullif(btrim(new.tier),''),'Standard') for update;
 if not found or not allowed.is_active then raise exception 'Select an active pass type for this event'; end if;
 new.tier=allowed.name;
 if allowed.capacity is not null then
   select
     (select count(*) from public.gp_passes p where p.event_id=new.event_id and p.tier=allowed.name and p.id is distinct from new.id)
     +(select count(*) from public.gp_registrations r where r.event_id=new.event_id and r.pass_type_id=allowed.id and r.status='approved' and r.payment_status='pending')
   into used_total;
   if used_total>=allowed.capacity then raise exception 'This pass type has reached its capacity'; end if;
 end if;
 return new;
end $$;
commit;