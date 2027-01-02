begin;

create or replace function public.gp_school_group_list(p_event uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  e public.gp_events;
begin
  if auth.uid() is null or not public.gp_team_permission(p_event,'registrations') then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  select * into e from public.gp_events where id=p_event;
  if not found then
    raise exception 'Event unavailable';
  end if;

  return jsonb_build_object(
    'approval_mode', e.school_approval_mode,
    'groups', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id',g.id,
            'school_name',g.school_name,
            'school_email',g.school_email,
            'school_phone',g.school_phone,
            'city',g.city,
            'district',g.district,
            'entry_capacity',g.entry_capacity,
            'status',g.status,
            'created_at',g.created_at,
            'student_count',(select count(*) from public.gp_school_students s where s.group_id=g.id),
            'teacher_count',(select count(*) from public.gp_school_teachers t where t.group_id=g.id),
            'checked_in_count',(select count(*) from public.gp_school_scans x where x.group_id=g.id)
          )
          order by g.created_at desc
        )
        from public.gp_school_groups g
        where g.event_id=p_event
      ),
      '[]'::jsonb
    ),
    'totals', jsonb_build_object(
      'schools',(select count(*) from public.gp_school_groups where event_id=p_event),
      'teachers',(select count(*) from public.gp_school_teachers where event_id=p_event),
      'students',(select count(*) from public.gp_school_students where event_id=p_event),
      'checked_in',(select count(*) from public.gp_school_scans where event_id=p_event),
      'pending',(select count(*) from public.gp_school_groups where event_id=p_event and status='pending')
    )
  );
end;
$$;

notify pgrst, 'reload schema';
commit;