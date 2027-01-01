begin;
create or replace function public.gp_team_list(p_event uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare ev public.gp_events;
begin
  if not public.gp_team_permission(p_event,'team') then
    raise exception 'Event unavailable' using errcode='42501';
  end if;
  select * into strict ev from public.gp_events where id=p_event;

  return jsonb_build_object(
    'event_name',ev.name,
    'role',public.gp_team_role(p_event),
    'members',coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id',u.id,'email',u.email,'role',m.role,'joined_at',m.joined_at,
        'is_admin',u.id is not distinct from ev.admin_id
      ) order by m.position,lower(u.email))
      from (
        select ev.owner_id as user_id,'owner' as role,null::timestamptz as joined_at,1 as position
        union all
        select ev.admin_id,'admin',ev.created_at,2 where ev.admin_id<>ev.owner_id
        union all
        select t.user_id,t.role,t.joined_at,3
        from public.gp_event_members t
        where t.event_id=p_event and t.user_id<>ev.owner_id and t.user_id is distinct from ev.admin_id
      ) m join auth.users u on u.id=m.user_id
    ),'[]'::jsonb),
    'invites',case when public.gp_team_permission(p_event,'administer') then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',i.id,'email',i.email,'role',i.role,
        'expires_at',i.expires_at,'created_at',i.created_at,
        'email_sent_at',(select d.sent_at from public.gp_event_invite_mail d where d.invite_id=i.id and d.sent_at>=i.created_at),
        'email_error',(select d.last_error from public.gp_event_invite_mail d where d.invite_id=i.id and d.attempted_at>=i.created_at),
        'email_state',coalesce((
          select case
            when d.sent_at>=i.created_at then 'sent'
            when d.attempted_at>=i.created_at and d.attempted_at>now()-interval '60 seconds' then 'sending'
            when d.last_error is not null and d.attempted_at>=i.created_at then 'failed'
            else 'pending'
          end
          from public.gp_event_invite_mail d
          where d.invite_id=i.id
        ),'pending')
      ) order by i.created_at desc)
      from public.gp_event_invites i
      where i.event_id=p_event and i.status='pending' and i.expires_at>now()
    ),'[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;
notify pgrst,'reload schema';
commit;