# EntryGo 2.0 — Complete Repository Audit Report (Phase 00)

**Date:** 2026-12-08  
**Scope:** Full-stack audit of `index.html`, `gate/index.html`, `p/index.html`, `admin/index.html`, `config.js`, `schema.sql`, `assets/js/*`, `assets/css/gatepass.css`, `sw.js`, `manifest.json`, `vercel.json`, `netlify.toml`.

## Critical Security & Functional Findings

| ID | Severity | File & Line | Root Cause | Proposed Correction |
|----|----------|-------------|------------|---------------------|
| **SEC-01** | **CRITICAL** | `schema.sql:231, 396` | `gp_admit` has 6 parameters `(uuid, uuid, text, text, text, text)`, but `REVOKE ALL` only targets the 5-parameter signature, leaving the 6-arg `SECURITY DEFINER` function executable by `anon`/`authenticated`. | Revoke `ALL` on `public.gp_admit(uuid, uuid, text, text, text, text)` from `public, anon, authenticated`. |
| **SEC-02** | **CRITICAL** | `assets/js/core.js:65-95` | Production `rpc("gp_scan")` / `gp_gate_admit` errors fall back to `localBackend` or synthetic `ENTRY OK` responses. | Remove all production `localStorage`/`localBackend` admission fallbacks; only allow `ENTRY OK` on confirmed atomic PostgreSQL response. |
| **SEC-03** | **CRITICAL** | `assets/js/organiser.js:1186-1244` | `addPasses` falls back to `localBackend.addPasses` when Supabase insert fails or is unauthorized. | Remove local pass issuance fallback in production; surface the actual database error. |
| **SEC-04** | **HIGH** | `assets/js/gate.js:148, 226` | `localStorage.getItem("gp_tier_" + token)` overrides server-authoritative pass tiers in production. | Remove `gp_tier_` localStorage override in production; trust only server-returned `tier`. |
| **SEC-05** | **HIGH** | `schema.sql` (`gp_pass`) | Public pass lookup `gp_pass` may expose private contact details. | Exclude `contact` from public `gp_pass` response. |
| **SEC-06** | **HIGH** | `assets/js/csv.js` | Exported CSV cells starting with `=`, `+`, `-`, `@` are not neutralized against spreadsheet formula injection. | Prefix formula-triggering characters with `'` during CSV export. |
| **SEC-07** | **MEDIUM** | `config.js:5`, `core.js:7, 29` | Obsolete `ZENTRYX` / `zx_prefer_local` references remain. | Remove `ZENTRYX` branding and `zx_prefer_local` bypass. |
| **SEC-08** | **MEDIUM** | `sw.js:51-60` | Service worker caches `GET` responses broadly without isolating EntryGo-only caches or skipping auth/private routes. | Scope cache cleanup to `entrygo-*` prefixes and never cache auth/API responses. |
