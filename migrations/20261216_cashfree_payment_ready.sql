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
