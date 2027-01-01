-- EntryGo registration email delivery: private status links and idempotent notification records.
-- Applied to the production Supabase project before this source migration was committed.
begin;

create table if not exists public.gp_registration_status_links (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  registration_id uuid not null references public.gp_registrations(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists gp_registration_status_links_registration_idx
  on public.gp_registration_status_links(registration_id, created_at desc);
alter table public.gp_registration_status_links enable row level security;
revoke all on public.gp_registration_status_links from public, anon, authenticated;

create table if not exists public.gp_registration_email_notifications (
  registration_id uuid not null references public.gp_registrations(id) on delete cascade,
  notification_type text not null check (notification_type in ('submitted','approved_free','approved_paid','rejected','pass_ready')),
  status text not null check (status in ('sending','sent','failed')),
  attempts integer not null default 1 check (attempts > 0),
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  primary key (registration_id, notification_type)
);
create index if not exists gp_registration_email_notifications_status_idx
  on public.gp_registration_email_notifications(status, updated_at);
alter table public.gp_registration_email_notifications enable row level security;
revoke all on public.gp_registration_email_notifications from public, anon, authenticated;

-- Existing receipt links remain valid. Email links are random tokens stored as SHA-256 hashes only.
create or replace function public.gp_reg_status(p_receipt text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'status',r.status,
    'event_name',e.name,
    'fee_paise',r.fee_paise,
    'payment_status',r.payment_status,
    'pass_token',case when r.status='approved' and r.payment_status in ('free','paid') then p.token else null end
  )
  from public.gp_registrations r
  join public.gp_events e on e.id=r.event_id
  left join public.gp_passes p on p.id=r.pass_id and p.event_id=r.event_id
  where p_receipt ~ '^[0-9a-f]{48}$'
    and (
      r.receipt_hash=encode(extensions.digest(p_receipt,'sha256'),'hex')
      or exists (
        select 1 from public.gp_registration_status_links l
        where l.registration_id=r.id
          and l.token_hash=encode(extensions.digest(p_receipt,'sha256'),'hex')
      )
    )
  limit 1;
$$;

-- Server-only context for initial public submission emails.
create or replace function public.gp_email_public_context(p_receipt text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'registration_id',r.id,
    'recipient_email',case
      when r.contact ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then lower(r.contact)
      else (
        select lower(value)
        from jsonb_each_text(coalesce(r.answers,'{}'::jsonb))
        where value ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
        order by key
        limit 1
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

-- Admin context derives the identity from auth.uid() and verifies event permission.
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
      when r.contact ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then lower(r.contact)
      else (
        select lower(value) from jsonb_each_text(coalesce(r.answers,'{}'::jsonb))
        where value ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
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

-- Payment context is restricted to approved, paid registrations that already own a pass.
create or replace function public.gp_email_payment_context(p_registration uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'registration_id',r.id,
    'recipient_email',case
      when r.contact ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then lower(r.contact)
      else (
        select lower(value) from jsonb_each_text(coalesce(r.answers,'{}'::jsonb))
        where value ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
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

-- Claim each notification type once; failed deliveries can be retried without duplicating a sent email.
create or replace function public.gp_email_claim(p_registration uuid,p_type text)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare current_status text;
begin
  if p_type not in ('submitted','approved_free','approved_paid','rejected','pass_ready') then
    raise exception 'Invalid notification type';
  end if;
  insert into public.gp_registration_email_notifications(registration_id,notification_type,status,attempts)
  values(p_registration,p_type,'sending',1)
  on conflict (registration_id,notification_type) do nothing;
  if found then return true; end if;
  select status into current_status
  from public.gp_registration_email_notifications
  where registration_id=p_registration and notification_type=p_type
  for update;
  if current_status='failed' then
    update public.gp_registration_email_notifications
    set status='sending',attempts=attempts+1,last_error=null,updated_at=now()
    where registration_id=p_registration and notification_type=p_type;
    return true;
  end if;
  return false;
end;
$$;

create or replace function public.gp_email_finish(
  p_registration uuid,p_type text,p_success boolean,p_provider_message_id text default null,p_error text default null
)
returns void language sql volatile security definer set search_path='' as $$
  update public.gp_registration_email_notifications
  set status=case when p_success then 'sent' else 'failed' end,
      provider_message_id=case when p_success then left(p_provider_message_id,200) else provider_message_id end,
      last_error=case when p_success then null else left(coalesce(p_error,'Delivery failed'),500) end,
      updated_at=now(),
      sent_at=case when p_success then now() else sent_at end
  where registration_id=p_registration and notification_type=p_type and status='sending';
$$;

-- Issue an email status token hash only to the trusted mailer.
create or replace function public.gp_email_issue_status_link(p_registration uuid,p_token_hash text)
returns void language plpgsql volatile security definer set search_path='' as $$
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid status token hash';
  end if;
  insert into public.gp_registration_status_links(token_hash,registration_id)
  values(p_token_hash,p_registration)
  on conflict(token_hash) do nothing;
  if not found and not exists (
    select 1 from public.gp_registration_status_links
    where token_hash=p_token_hash and registration_id=p_registration
  ) then
    raise exception 'Status link token collision';
  end if;
end;
$$;

revoke all on function public.gp_email_public_context(text),
  public.gp_email_payment_context(uuid),public.gp_email_claim(uuid,text),
  public.gp_email_finish(uuid,text,boolean,text,text),
  public.gp_email_issue_status_link(uuid,text)
  from public, anon, authenticated;
grant execute on function public.gp_email_public_context(text),
  public.gp_email_payment_context(uuid),public.gp_email_claim(uuid,text),
  public.gp_email_finish(uuid,text,boolean,text,text),
  public.gp_email_issue_status_link(uuid,text)
  to service_role;

revoke all on function public.gp_email_admin_context(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.gp_email_admin_context(uuid,uuid,text) to authenticated;

notify pgrst,'reload schema';
commit;
