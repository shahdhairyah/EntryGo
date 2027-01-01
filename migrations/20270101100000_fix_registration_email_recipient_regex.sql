-- Fix email recipient matching for EntryGo transactional notifications.
-- Use [.] instead of a backslash-escaped dot so SQL/regex string escaping cannot
-- turn valid email addresses into a false negative.
begin;

create or replace function public.gp_email_public_context(p_receipt text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'registration_id',r.id,
    'recipient_email',case
      when r.contact ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then lower(r.contact)
      else (
        select lower(value) from jsonb_each_text(coalesce(r.answers,'{}'::jsonb))
        where value ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
        order by key limit 1
      )
    end,
    'attendee_name',r.name,
    'event_name',e.name,
    'event_starts_at',e.starts_at,
    'event_venue',e.venue,
    'status',r.status,
    'fee_paise',r.fee_paise,
    'payment_status',r.payment_status,
    'pass_token',case when r.status='approved' and r.payment_status in ('free','paid') then p.token else null end
  )
  from public.gp_registrations r
  join public.gp_events e on e.id=r.event_id
  left join public.gp_passes p on p.id=r.pass_id and p.event_id=r.event_id
  where p_receipt ~ '^[0-9a-f]{48}$'
    and r.receipt_hash=encode(extensions.digest(p_receipt,'sha256'),'hex')
  limit 1;
$$;

create or replace function public.gp_email_admin_context(p_event uuid,p_registration uuid,p_decision text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if auth.uid() is null or p_decision not in ('approved','rejected') then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if not public.gp_team_permission(p_event,'registrations') then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  select jsonb_build_object(
    'registration_id',r.id,
    'recipient_email',case
      when r.contact ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then lower(r.contact)
      else (
        select lower(value) from jsonb_each_text(coalesce(r.answers,'{}'::jsonb))
        where value ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
        order by key limit 1
      )
    end,
    'attendee_name',r.name,
    'event_name',e.name,
    'event_starts_at',e.starts_at,
    'event_venue',e.venue,
    'status',r.status,
    'fee_paise',r.fee_paise,
    'payment_status',r.payment_status,
    'pass_token',case when r.status='approved' and r.payment_status in ('free','paid') then p.token else null end
  ) into result
  from public.gp_registrations r
  join public.gp_events e on e.id=r.event_id
  left join public.gp_passes p on p.id=r.pass_id and p.event_id=r.event_id
  where r.id=p_registration and r.event_id=p_event and r.status=p_decision;
  if result is null then raise exception 'Registration decision is not available'; end if;
  return result;
end;
$$;

create or replace function public.gp_email_payment_context(p_registration uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'registration_id',r.id,
    'recipient_email',case
      when r.contact ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then lower(r.contact)
      else (
        select lower(value) from jsonb_each_text(coalesce(r.answers,'{}'::jsonb))
        where value ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
        order by key limit 1
      )
    end,
    'attendee_name',r.name,
    'event_name',e.name,
    'event_starts_at',e.starts_at,
    'event_venue',e.venue,
    'status',r.status,
    'fee_paise',r.fee_paise,
    'payment_status',r.payment_status,
    'pass_token',p.token
  )
  from public.gp_registrations r
  join public.gp_events e on e.id=r.event_id
  join public.gp_passes p on p.id=r.pass_id and p.event_id=r.event_id
  where r.id=p_registration and r.status='approved' and r.payment_status='paid'
  limit 1;
$$;

notify pgrst,'reload schema';
commit;
