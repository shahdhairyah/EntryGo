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
