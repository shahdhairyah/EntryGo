-- Migration 001: Security Hardening (Phase 01)
-- Backward-compatible, idempotent migration for existing EntryGo databases.

-- 1. Fix gp_admit 6-parameter privilege signature so anon/authenticated/public cannot call it directly.
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'gp_admit'
  ) then
    revoke all on function public.gp_admit(uuid, uuid, text, text, text, text) from public, anon, authenticated;
  end if;
end $$;
