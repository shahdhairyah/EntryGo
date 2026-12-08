# EntryGo 2.0 — Master Implementation Plan (Phases 00–14)

## Phase Execution Order
1. **Phase 00 (Audit)**: Inventory all files, security risks, and bugs in `docs/AUDIT_REPORT.md`.
2. **Phase 01 (Critical Security & Functional Fixes)**:
   - Remove synthetic scan success and `localBackend` admission fallbacks in `assets/js/core.js`.
   - Remove `gp_tier_` localStorage overrides in `assets/js/gate.js`.
   - Remove local pass issuance fallback in `assets/js/organiser.js`.
   - Fix `gp_admit` 6-parameter `REVOKE` in `schema.sql` and add versioned SQL migration `migrations/001_security_hardening.sql`.
   - Neutralize CSV formula injection in `assets/js/csv.js`.
   - Remove obsolete `ZENTRYX` references.
   - Add automated unit/regression tests (`tests/`) with `package.json` (`vitest` / Node test runner).
3. **Phase 02–03 (Database Modernization & RBAC)**: Versioned migrations for organisations, event sessions, gates, audit logs, and strict RLS.
4. **Phase 04–09 (Core Platform Upgrades)**: Organiser SaaS workspace, QR-pass engine, advanced gate scanner, CSV/XLSX import, dispatch tracking, and multi-session access.
5. **Phase 10–14 (UI/UX, Performance, DevSecOps & Release)**: Design system, modularization, PWA hardening, CI/CD, and complete documentation.
