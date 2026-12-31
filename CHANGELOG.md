## 2026-12-31
- Added event-level public registration approval modes: manual review or automatic approval.
- Automatic approval issues free digital passes immediately and reserves paid registrations until verified payment.
- Preserved manual approval as the default; existing applications are not retroactively changed.
- Added transaction-safe, capacity-aware, idempotent public submission handling and approval-mode controls.

## 2026-12-16 — Complete credential layout and print preflight
- All five print densities retain event name, host, date/time, venue, attendee, pass category, serial/reference, QR and admission guidance. Compact layouts use a dedicated QR rail; adaptive text fitting and preflight flag overflow or missing QR before printing. Added first-sheet test printing. Contact information and registration answers remain private.

## 2026-12-16 — Flexible A4 badge density
- Added compact six-up and economy eight-up print formats, responsive print typography, white 27 mm QR areas and scan-test guidance. Four-up remains the default for new designs; existing saved formats remain supported.

## 2026-12-16 — Badge Studio Pro
- Eight creative themes, classic/wide/large print formats, typography, category band, contour and dot textures, cutting guides and preview zoom. Print sheet pagination adjusts to format without regenerating the QR credentials. Existing locally saved designs remain compatible.

## 2026-12-16 — Badge Studio
- Added live multi-theme badge customisation with colours, patterns, headings, tagline, logo visibility and ink saver. Event designs can be saved in the current browser. Existing QR payloads, tier labels, admission status and four-up A4 layout are preserved.
- Updated service worker and added regression coverage.

## 2026-12-16 — Temporary attendee dispatch removal
- Removed attendee email previews, WhatsApp handoffs, bulk dispatch queue, and local dispatch status controls from pass management. Copy links, CSV export, printing, and admission workflows remain available. Team invitation emails and authentication are unchanged.
- Updated responsive directory layout and service-worker cache version; added dispatch-removal regression coverage.

## 2.0.0 — Design System & Security Hardening
- **Security**: Removed synthetic `gp_scan` fallbacks in `assets/js/core.js`, removed `gp_tier_` localStorage overrides in `assets/js/gate.js`, fixed 6-parameter `gp_admit` `REVOKE` in `schema.sql` + `migrations/001_security_hardening.sql`, neutralized CSV formula injection in `assets/js/csv.js`, removed `ZENTRYX` references, and scoped `sw.js` cache cleanup.
- **Design System**: Added `assets/css/tokens.css`, `assets/css/base.css`, `assets/css/components.css`, `assets/js/components/header.js`, `assets/js/components/footer.js`, and `DESIGN.md`.
- **Features**: Dedicated Pass Management page (`#/e/<id>/passes`), Printable Badges (PDF), Pass Branding Studio + `migrations/002_horizon_branding.sql`, Multi-Gate Audit & Fraud Alerts, and responsive Gate Scanner.
- **Tests**: Added `tests/regression.test.mjs` (5/5 passing).
