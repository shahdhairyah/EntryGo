-- Event-scoped pass type catalog. Existing credentials retain their labels and QR tokens.
begin;
create table if not exists public.gp_pass_types (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.gp_events(id) on delete cascade,
 name text not null check (char_length(btrim(name)) between 1 and 48 and name=btrim(name)),
 description text not null default '' check (char_length(description)<=240),
 color text not null default '#38BDF8' check (color ~ '^#[0-9A-Fa-f]{6}$'),
 access_notes text not null default '' check (char_length(access_notes)<=240),
 capacity integer check (capacity is null or capacity>=0),
 is_active boolean not null default true,
 is_default boolean not null default false,
 sort_order integer not null default 0,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(event_id,name),
 unique(event_id,id)
);
create index if not exists gp_pass_types_event_order on public.gp_pass_types(event_id,sort_order,name);
create unique index if not exists gp_pass_types_one_default on public.gp_pass_types(event_id) where is_default;
alter table public.gp_pass_types enable row level security;
grant select,insert,update,delete on public.gp_pass_types to authenticated;
drop policy if exists gp_pass_types_read on public.gp_pass_types;
create policy gp_pass_types_read on public.gp_pass_types for select to authenticated using (public.gp_team_permission(event_id,'read'));
drop policy if exists gp_pass_types_insert on public.gp_pass_types;
create policy gp_pass_types_insert on public.gp_pass_types for insert to authenticated with check (public.gp_team_role(event_id) in ('owner','admin'));
drop policy if exists gp_pass_types_update on public.gp_pass_types;
create policy gp_pass_types_update on public.gp_pass_types for update to authenticated using (public.gp_team_role(event_id) in ('owner','admin')) with check (public.gp_team_role(event_id) in ('owner','admin'));
drop policy if exists gp_pass_types_delete on public.gp_pass_types;
create policy gp_pass_types_delete on public.gp_pass_types for delete to authenticated using (public.gp_team_role(event_id) in ('owner','admin'));

-- Backfill every pre-existing label so current passes are never orphaned.
insert into public.gp_pass_types(event_id,name,color,is_default,sort_order)
select ev.id,types.name,
 case when types.name='VIP' then '#EAB308' when types.name='Volunteer' then '#F97316' when types.name='Backstage' then '#A855F7' else '#38BDF8' end,
 types.name='Standard',case when types.name='Standard' then 0 else 10 end
from public.gp_events ev
cross join lateral (
 select 'Standard'::text as name
 union select distinct btrim(p.tier) from public.gp_passes p where p.event_id=ev.id and nullif(btrim(p.tier),'') is not null
) types
on conflict(event_id,name) do nothing;

-- Seed Standard for new events, without changing any legacy pass.
create or replace function public.gp_seed_event_pass_types() returns trigger language plpgsql set search_path='' as $$
begin
 insert into public.gp_pass_types(event_id,name,is_default,color) values(new.id,'Standard',true,'#38BDF8');
 return new;
end $$;
drop trigger if exists gp_seed_event_pass_types on public.gp_events;
create trigger gp_seed_event_pass_types after insert on public.gp_events for each row execute function public.gp_seed_event_pass_types();

-- Prevent deleting labels in use, including while multiple editors are active.
create or replace function public.gp_guard_pass_type() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then
   if exists(select 1 from public.gp_passes where event_id=old.event_id and tier=old.name) then
     raise exception 'Pass type is assigned to issued passes; disable it instead';
   end if;
   return old;
 end if;
 if tg_op='UPDATE' then
   if new.event_id<>old.event_id then raise exception 'Pass type cannot change events'; end if;
   if new.name<>old.name and exists(select 1 from public.gp_passes where event_id=old.event_id and tier=old.name) then
     raise exception 'Pass type has issued passes; its name cannot be changed';
   end if;
 end if;
 new.updated_at=now();
 return new;
end $$;
drop trigger if exists gp_guard_pass_type on public.gp_pass_types;
create trigger gp_guard_pass_type before update or delete on public.gp_pass_types for each row execute function public.gp_guard_pass_type();

-- Validate only newly issued/changed tiers, preserving existing credentials.
create or replace function public.gp_validate_pass_tier() returns trigger language plpgsql set search_path='' as $$
declare allowed public.gp_pass_types;
begin
 if tg_op='UPDATE' and new.tier is not distinct from old.tier and new.event_id is not distinct from old.event_id then return new; end if;
 select * into allowed from public.gp_pass_types where event_id=new.event_id and name=coalesce(nullif(btrim(new.tier),''),'Standard') for update;
 if not found or not allowed.is_active then raise exception 'Select an active pass type for this event'; end if;
 new.tier=allowed.name;
 if allowed.capacity is not null and
    (select count(*) from public.gp_passes where event_id=new.event_id and tier=allowed.name and id is distinct from new.id) >=allowed.capacity then
    raise exception 'This pass type has reached its capacity';
 end if;
 return new;
end $$;
drop trigger if exists gp_validate_pass_tier on public.gp_passes;
create trigger gp_validate_pass_tier before insert or update of tier,event_id on public.gp_passes for each row execute function public.gp_validate_pass_tier();
commit;