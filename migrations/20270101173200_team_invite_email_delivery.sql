begin;

create table if not exists public.gp_event_invite_mail (
  invite_id uuid primary key references public.gp_event_invites(id) on delete cascade,
  event_id uuid not null references public.gp_events(id) on delete cascade,
  attempted_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  last_error text,
  updated_at timestamptz not null default now()
);

alter table public.gp_event_invite_mail enable row level security;
revoke all on public.gp_event_invite_mail from public, anon, authenticated;

create or replace function public.gp_team_invite_email_claim(
  p_event uuid,
  p_invite uuid,
  p_resend boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path=''
as $$
declare
  ev public.gp_events;
  invitation public.gp_event_invites;
  mail public.gp_event_invite_mail;
  actor_email text;
begin
  if auth.uid() is null or not public.gp_team_permission(p_event,'administer') then
    raise exception 'Only an event owner or admin can send team invitations' using errcode='42501';
  end if;

  select * into ev from public.gp_events where id=p_event;
  if not found then raise exception 'Event unavailable' using errcode='42501'; end if;

  select * into invitation
  from public.gp_event_invites
  where id=p_invite and event_id=p_event
  for update;
  if not found or invitation.status<>'pending' or invitation.expires_at<=now() then
    raise exception 'Invitation is no longer available' using errcode='42501';
  end if;

  insert into public.gp_event_invite_mail(invite_id,event_id)
  values(p_invite,p_event)
  on conflict(invite_id) do nothing;

  select * into mail
  from public.gp_event_invite_mail
  where invite_id=p_invite and event_id=p_event
  for update;

  -- A row can be re-invited after expiry/revocation. A new created_at starts a new delivery cycle.
  if mail.attempted_at is not null
     and mail.attempted_at>=invitation.created_at
     and mail.attempted_at>now()-interval '60 seconds' then
    return jsonb_build_object('claimed',false,'reason','in_progress');
  end if;

  if mail.sent_at is not null
     and mail.sent_at>=invitation.created_at
     and not coalesce(p_resend,false) then
    return jsonb_build_object('claimed',false,'reason','already_sent','sent_at',mail.sent_at);
  end if;

  update public.gp_event_invite_mail
  set attempted_at=now(),
      sent_at=case when sent_at<invitation.created_at then null else sent_at end,
      provider_message_id=case when sent_at<invitation.created_at then null else provider_message_id end,
      last_error=null,
      updated_at=now()
  where invite_id=p_invite;

  select email into actor_email from auth.users where id=auth.uid();

  return jsonb_build_object(
    'claimed',true,
    'event_id',ev.id,
    'invitation_id',invitation.id,
    'recipient_email',invitation.email,
    'event_name',ev.name,
    'event_venue',ev.venue,
    'event_starts_at',ev.starts_at,
    'event_ends_at',ev.ends_at,
    'role',invitation.role,
    'expires_at',invitation.expires_at,
    'inviter_email',coalesce(actor_email,'Event organiser')
  );
end;
$$;

create or replace function public.gp_team_invite_email_finish(
  p_event uuid,
  p_invite uuid,
  p_success boolean,
  p_provider_message_id text default null,
  p_error text default null
)
returns boolean
language plpgsql
volatile
security definer
set search_path=''
as $$
begin
  if auth.uid() is null or not public.gp_team_permission(p_event,'administer') then
    raise exception 'Only an event owner or admin can update invitation delivery' using errcode='42501';
  end if;
  if p_success is null then raise exception 'Invalid delivery status'; end if;

  update public.gp_event_invite_mail
  set sent_at=case when p_success then now() else null end,
      provider_message_id=case when p_success then left(coalesce(p_provider_message_id,''),240) else null end,
      last_error=case when p_success then null else left(coalesce(p_error,'Email delivery failed.'),320) end,
      updated_at=now()
  where invite_id=p_invite
    and event_id=p_event
    and attempted_at is not null
    and attempted_at>now()-interval '10 minutes';

  if not found then raise exception 'Invitation delivery attempt expired. Request a new send.'; end if;
  return true;
end;
$$;

revoke all on function public.gp_team_invite_email_claim(uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.gp_team_invite_email_finish(uuid,uuid,boolean,text,text) from public,anon,authenticated;
grant execute on function public.gp_team_invite_email_claim(uuid,uuid,boolean) to authenticated;
grant execute on function public.gp_team_invite_email_finish(uuid,uuid,boolean,text,text) to authenticated;

notify pgrst,'reload schema';
commit;