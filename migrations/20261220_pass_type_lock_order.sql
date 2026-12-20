begin;
-- Maintain one lock order: event -> pass type -> registration, matching approval/payment issuance.
do $$
declare src text;
begin
 src:=pg_get_functiondef('public.gp_reg_submit_typed(uuid,integer,text,jsonb,text,uuid)'::regprocedure);
 if position(' select * into chosen from public.gp_pass_types' in src)=0 then raise exception 'Typed registration definition changed'; end if;
 execute replace(src,' select * into chosen from public.gp_pass_types',
 ' perform 1 from public.gp_events where id=p_event for update;'||chr(10)||' if not found then raise exception ''Event unavailable''; end if;'||chr(10)||' select * into chosen from public.gp_pass_types');
end $$;
commit;