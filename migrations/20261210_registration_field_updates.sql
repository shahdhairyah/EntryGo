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
