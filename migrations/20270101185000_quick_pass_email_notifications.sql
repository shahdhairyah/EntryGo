-- Secure, idempotent email delivery for passes created from Quick Pass Generator.
begin;
create table if not exists public.gp_pass_email_notifications (
  pass_id uuid primary key references public.gp_passes(id) on delete cascade,
  event_id uuid not null references public.gp_events(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','sent','failed')),
  attempts integer not null default 0 check (attempts >= 0),
  provider_message_id text,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists gp_pass_email_notifications_event_status
  on public.gp_pass_email_notifications(event_id,status,updated_at desc);
alter table public.gp_pass_email_notifications enable row level security;
revoke all on public.gp_pass_email_notifications from public,anon,authenticated;

create or replace function public.gp_email_manual_pass_context(p_event uuid,p_pass uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare result jsonb;
begin
  if auth.uid() is null or not public.gp_team_permission(p_event,'passes') then
    raise exception 'Not authorised to email passes for this event' using errcode='42501';
  end if;
  select jsonb_build_object(
    'event_id',e.id,'pass_id',p.id,'attendee_name',p.name,
    'recipient_email',p.contact,'event_name',e.name,'event_venue',e.venue,
    'event_starts_at',e.starts_at,'pass_tier',p.tier,'pass_token',p.token
  ) into result
  from public.gp_passes p join public.gp_events e on e.id=p.event_id
  where p.id=p_pass and p.event_id=p_event;
  if result is null then raise exception 'Pass not found for this event' using errcode='P0002'; end if;
  return result;
end;
$$;

create or replace function public.gp_email_manual_pass_claim(p_event uuid,p_pass uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
declare claimed boolean := false;
begin
  if auth.uid() is null or not public.gp_team_permission(p_event,'passes') then
    raise exception 'Not authorised to send pass email' using errcode='42501';
  end if;
  if not exists(select 1 from public.gp_passes where id=p_pass and event_id=p_event) then
    raise exception 'Pass not found for this event' using errcode='P0002';
  end if;
  insert into public.gp_pass_email_notifications as current_notice(pass_id,event_id,status,attempts)
  values(p_pass,p_event,'pending',1)
  on conflict(pass_id) do update
    set status='pending',attempts=current_notice.attempts+1,
        provider_message_id=null,last_error=null,updated_at=now()
    where current_notice.event_id=p_event
      and current_notice.status<>'sent'
      and (current_notice.status<>'pending' or current_notice.updated_at<now()-interval '10 minutes')
  returning true into claimed;
  return coalesce(claimed,false);
end;
$$;

create or replace function public.gp_email_manual_pass_finish(
  p_event uuid,p_pass uuid,p_success boolean,
  p_provider_message_id text default null,p_error text default null
)
returns boolean language plpgsql security definer set search_path=''
as $$
declare changed boolean := false;
begin
  if auth.uid() is null or not public.gp_team_permission(p_event,'passes') then
    raise exception 'Not authorised to update pass email status' using errcode='42501';
  end if;
  update public.gp_pass_email_notifications
  set status=case when p_success then 'sent' else 'failed' end,
      provider_message_id=case when p_success then left(p_provider_message_id,200) else null end,
      last_error=case when p_success then null else left(coalesce(p_error,'Email delivery failed'),1000) end,
      sent_at=case when p_success then now() else null end,updated_at=now()
  where event_id=p_event and pass_id=p_pass and status='pending'
  returning true into changed;
  return coalesce(changed,false);
end;
$$;

revoke all on function public.gp_email_manual_pass_context(uuid,uuid) from public,anon;
revoke all on function public.gp_email_manual_pass_claim(uuid,uuid) from public,anon;
revoke all on function public.gp_email_manual_pass_finish(uuid,uuid,boolean,text,text) from public,anon;
grant execute on function public.gp_email_manual_pass_context(uuid,uuid) to authenticated;
grant execute on function public.gp_email_manual_pass_claim(uuid,uuid) to authenticated;
grant execute on function public.gp_email_manual_pass_finish(uuid,uuid,boolean,text,text) to authenticated;
commit;
