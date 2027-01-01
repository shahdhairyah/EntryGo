begin;

-- Organiser-authorised single and bulk pass deletion.
-- Paid passes are deliberately excluded until the platform has a refund workflow.
create or replace function public.gp_passes_delete(p_event uuid,p_pass_ids uuid[])
returns jsonb
language plpgsql
volatile
security definer
set search_path=''
as $$
declare
  v_ids uuid[];
  v_deleted_ids uuid[];
  v_existing integer := 0;
  v_protected_paid integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode='42501';
  end if;
  if p_event is null then
    raise exception 'Event is required';
  end if;
  if p_pass_ids is null or cardinality(p_pass_ids)=0 then
    raise exception 'Select at least one pass';
  end if;
  if cardinality(p_pass_ids)>500 then
    raise exception 'Delete up to 500 passes at a time';
  end if;

  select coalesce(array_agg(distinct requested_id),array[]::uuid[])
    into v_ids
  from unnest(p_pass_ids) as requested(requested_id)
  where requested_id is not null;

  if coalesce(cardinality(v_ids),0)=0 then
    raise exception 'Select at least one valid pass';
  end if;

  -- Lock the event and the relevant registration/pass rows so a concurrent
  -- payment update cannot slip between the paid-pass check and deletion.
  perform 1
  from public.gp_events e
  where e.id=p_event
  for update;

  if not found or not public.gp_team_permission(p_event,'passes') then
    raise exception 'Not authorised to delete passes for this event' using errcode='42501';
  end if;

  perform 1
  from public.gp_registrations r
  where r.event_id=p_event and r.pass_id=any(v_ids)
  for update;

  perform 1
  from public.gp_passes p
  where p.event_id=p_event and p.id=any(v_ids)
  for update;

  select count(*) into v_existing
  from public.gp_passes p
  where p.event_id=p_event and p.id=any(v_ids);

  select count(distinct p.id) into v_protected_paid
  from public.gp_passes p
  join public.gp_registrations r
    on r.event_id=p.event_id and r.pass_id=p.id
  where p.event_id=p_event
    and p.id=any(v_ids)
    and r.payment_status='paid';

  with removed as (
    delete from public.gp_passes p
    where p.event_id=p_event
      and p.id=any(v_ids)
      and not exists (
        select 1
        from public.gp_registrations r
        where r.event_id=p_event
          and r.pass_id=p.id
          and r.payment_status='paid'
      )
    returning p.id
  )
  select coalesce(array_agg(id order by id),array[]::uuid[])
    into v_deleted_ids
  from removed;

  return jsonb_build_object(
    'deleted',coalesce(cardinality(v_deleted_ids),0),
    'protected_paid',v_protected_paid,
    'not_found',greatest(cardinality(v_ids)-v_existing,0),
    'deleted_ids',to_jsonb(v_deleted_ids)
  );
end;
$$;

revoke all on function public.gp_passes_delete(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.gp_passes_delete(uuid,uuid[]) to authenticated;

commit;