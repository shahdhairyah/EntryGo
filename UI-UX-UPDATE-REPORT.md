# EntryGo — Next-Generation UI/UX Redesign & Update Report

## Design direction
Midnight navy, mint accents, restrained animation, high-contrast type, consistent surfaces and visible keyboard focus. Existing static HTML/CSS/JS architecture, Supabase integration, QR routes and admission RPC contracts retained.

| Area | Previous issue | Implemented change |
| --- | --- | --- |
| Landing | Sign-in was the principal content; pointer tilt dominated | Responsive marketing hero, illustrative ticket, workflow, sign-in workspace, feature cards and FAQ |
| Auth | Unconditional email UI despite disabled configuration; OAuth errors not shown; demo hash listener absent | Config-aware sign-in, explicit local demo, OAuth feedback, demo routing and sign-out handling |
| Organiser | Narrow catalog | Expanded event catalog and common visual system |
| Gate | Premature camera-ready label; missing recent scan target | Join layout, camera and connection state, recent activity, verdict key and keyboard dismissal |
| Gate polling | One-second overlapping calls | Five-second polling, in-flight guard and stale-code response guard |
| Pass | Moving QR; repeated DOM replacement; local tier override | Stable ticket, dark QR with four-module margin, server tier, cached-status label and signature-based rendering |
| Shared | Legacy CSS and hidden mobile nav | Additive next.css layer, mobile navigation, focus and reduced motion |
| PWA | Old cache and broad request caching | Version bump, extra shell assets and same-origin GET-only caching |

## Verification checklist (not executed here)
- [ ] Desktop/mobile layouts at 320, 390, 768 and 1440 px, keyboard, contrast and reduced motion.
- [ ] Google OAuth, provider configuration, sign-out, event creation and CSV import.
- [ ] Demo navigation and sign-out; never use demo data for real admissions.
- [ ] Chrome Android and Safari iOS camera, permissions, torch, camera switch, gallery and attendee search.
- [ ] Valid, repeated, wrong-event, unknown, rotated-code and disconnected scans; simultaneous scan on two phones.
- [ ] Valid, used, revoked, malformed and offline pass links; copying, print and QR scanning.
- [ ] Service worker update and offline shell; deployment, browser accessibility and performance tests.

## Limits and rollback
No database migrations, secrets or admission RPC changes. Browser execution, production credentials, real camera and deployment require separate verification. Legacy CSS retained as an additive design migration. The illustrated landing ticket is not a credential. Local caching and demo behavior remain subject to existing privacy and security assumptions. Revert the redesign commit to roll back.
