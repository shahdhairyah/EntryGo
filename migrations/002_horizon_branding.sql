-- Migration 002: EntryGo Horizon Pass Branding Columns
-- Backward-compatible, idempotent migration for gp_events.

alter table if exists public.gp_events
  add column if not exists brand_template text default 'horizon-minimal',
  add column if not exists brand_accent text default '#6366F1',
  add column if not exists brand_accent2 text default '#818CF8',
  add column if not exists brand_bg text,
  add column if not exists brand_text text,
  add column if not exists brand_logo text,
  add column if not exists brand_tagline text;
