# Changelog

## 2.0.0 — Design System & Security Hardening
- **Security**: Removed synthetic `gp_scan` fallbacks in `assets/js/core.js`, removed `gp_tier_` localStorage overrides in `assets/js/gate.js`, fixed 6-parameter `gp_admit` `REVOKE` in `schema.sql` + `migrations/001_security_hardening.sql`, neutralized CSV formula injection in `assets/js/csv.js`, removed `ZENTRYX` references, and scoped `sw.js` cache cleanup.
- **Design System**: Added `assets/css/tokens.css`, `assets/css/base.css`, `assets/css/components.css`, `assets/js/components/header.js`, `assets/js/components/footer.js`, and `DESIGN.md`.
- **Features**: Dedicated Pass Management page (`#/e/<id>/passes`), Printable Badges (PDF), Pass Branding Studio + `migrations/002_horizon_branding.sql`, Multi-Gate Audit & Fraud Alerts, and responsive Gate Scanner.
- **Tests**: Added `tests/regression.test.mjs` (5/5 passing).
