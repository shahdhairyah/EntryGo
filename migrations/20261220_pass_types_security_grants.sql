begin;
-- Pass type catalog is private to authorised organisers. Public forms expose only a curated RPC projection.
revoke all on public.gp_pass_types from public,anon;
grant select,insert,update,delete on public.gp_pass_types to authenticated;
-- Default functions are invoked only through protected RPCs and triggers.
revoke all on function public.gp_validate_session_type() from public,anon,authenticated;
revoke all on function public.gp_pass_type_capacity_guard() from public,anon,authenticated;
commit;