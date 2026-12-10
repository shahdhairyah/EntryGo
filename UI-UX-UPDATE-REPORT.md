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


## Studio refinement — Home and gate
- Editorial cream/forest public homepage; existing event imagery, animated illustrative ticket, interactive three-stage product walkthrough, feature sections, sign-in CTA and FAQs.
- Staff-only gate layout with connection panel, admission progress, remaining count, camera workspace and persisted sound/vibration settings.
- Responsive layouts, keyboard controls, reduced-motion rules and shared compact footer.
- Fixed missing toast import, camera scan loop while verdict/search is visible, photo bitmap disposal and join loading feedback.
- No backend, database, or attendee-pass source changes. The public previews are illustrative; no fake live usage metrics or credentials.
- Browser/device and production deployment checks remain required. The Studio CSS is loaded only by home and gate routes.


## Noir refinement — all main routes and attendee wallet
- Permanent dark theme on the homepage, organiser workspace, gate scanner and digital pass; no persisted light preference.
- Rebuilt the pass HTML, JavaScript and standalone wallet CSS; responsive event ticket, tier/status, QR enlargement, copy/share, print/PDF and refresh controls.
- Unused, used, missing, loading, offline/cache and local-demo states are distinct; used tickets no longer present an active QR.
- Cached data is minimized to display fields; server admission checks remain authoritative. Cache is not proof of validity.
- Theme metadata, PWA cache version and manifest updated. No database or admission RPC modifications.
- Known backend observation: gp_pass currently returns contact data and gp_scan does not enforce qr_active; this UI release does not change either backend behavior. New pass cache does not retain contact data. Full browser, print, camera, real-account and deployment tests remain pending.

## Orbit refinement — navigation and organiser workspace
- Replaced shared navbar on all three routes, responsive links and native account menu.
- Minimal animated dark landing, three-step flow, existing authentication and FAQ.
- Organiser dashboard has sidebar, event card library, search/sort and actual event totals.
- Event dashboard has registration, gate, check-in, analytics and attendee panels; pass workspace retains dispatch, export, filters, tier updates and print actions.
- Fixed missing-element errors across event and pass routes, guarded stale async navigation and live scan updates, five-second non-overlapping scan polling, and honest tier update errors. Gate count reflects recorded activity, not connected devices.
- No database schema changes. Browser rendering, authentication, camera and production deployment remain unverified.

## Orbit reliability and footer correction
- Removed Resources, open-source and support links from the footer on all three pages. Compact brand, product navigation and developer attribution replace the old footer.
- Restored missing event state loading in event overview and pass management (both previously referenced undeclared ev/state, causing ReferenceError). Added event information panel, loading/retry/access-denied states, stale response guards and null-safe fields.
- Demo event IDs route correctly; valid production UUIDs remain authenticated and protected by existing RLS. Login deep links are retained when possible. Event data is not made public.
- No database changes. Production account and the supplied private event record require authenticated browser verification.

## A4 badge print redesign
- Print preview now explicitly groups selected passes into four per A4 portrait sheet (2 × 2), with 10 mm page margins and 4 mm gutters. Final partial sheet contains only remaining passes.
- Premium ink-friendly white badge, event accent, attendee name/tier, event details, masked pass reference, cut boundaries, and 37 mm black-on-white QR with four-module quiet zone. Full contact details are omitted from printed badges for privacy. Browser Print / Save as PDF is available from the preview.
- Fixed checked-in/pending filter mismatch in printable selection. No QR payload or database changes. Physical printing and browser-specific page layout still need verification.

## Signature ticket print refinement
- New three-zone badge: dark event masthead with orbit motif, attendee-focused typography and tier-specific colour strip, perforation-style QR admission stub, masked reference and single-entry footer.
- Four passes per A4 portrait sheet retained; physical dimensions unchanged (93 × 136 mm). QR increased to 38 mm with black foreground, white background and four-module quiet zone. Existing QR payload, current status and filtering are preserved.
- Print preview offers optional ink-saver mode; no external images/fonts. Fixed-size fields adapt text sizes, with very long content subject to clipping. No attendee contact printed. Browser print and physical scans remain to be tested.

## Smart Experience — welcome, countdown, scan mode, milestones
- Successful admission shows a personalised welcome and event name; rejected/duplicate verdicts remain unchanged.
- Digital wallet shows a live scheduled-start countdown (days, hours, minutes, seconds). After the scheduled time it displays “Scheduled start reached”, not an assertion that the event is actually live.
- Full-viewport white scan mode preserves the original QR payload and uses optional Screen Wake Lock, released on close, route updates and page exit. Browser APIs cannot directly set device brightness; manual adjustment is advised.
- Gate and organiser workspaces celebrate confirmed admission-count crossings at 100, 500 and 1,000. Initial counts establish a baseline; repeated or older counts cannot replay a milestone in the same view session. Separate devices may celebrate independently; if several thresholds are crossed at once, the highest is displayed.
- No SQL migration: existing gp_pass, gp_scan, gp_gate_admit and gp_gate_stats supply all required fields. No new data or admission rules.
- Static syntax and helper regression checks performed; authenticated production/browser/camera tests remain unverified.

## EntryGo brand identity refresh
- Replaced the legacy logo with a transparent cropped mark from the selected generated portal-arrow design; refreshed the favicon and Apple touch icon on all three pages, plus the manifest icon. A simplified matching SVG is provided for scalable usage and printed badges.
- Kept the website's responsive text wordmark, existing layout and workflows. Updated PWA cache version and logo URL to refresh cached branding. No database changes.

## Pass Management Studio
- Rebuilt the attendee workspace with event context, admission metrics, responsive directory, explicit action scope, multi-selection, page navigation, search, tier/dispatch/admission filters and date/name sorting.
- Copy links, CSV export and four-up PDF printing now use selected, filtered or all passes explicitly. The existing all-event dispatch queue and individual email/WhatsApp handlers are retained. Dispatch markers are described as local, not verified delivery. Missing QR tokens no longer render unusable pass links in rows. CSV text fields receive spreadsheet formula-injection mitigation.
- No database changes. Browser layout, actual delivery and authenticated production actions remain to be verified.

## User-selected QR ribbon branding
- Replaced the arrow identity with a square, resized crop of the uploaded QR-ribbon emblem, retaining its original dark background and teal/blue/violet palette. Added a resized full artwork for public social preview images and updated the navbar tagline, favicons, manifest and printed badge mark. PNG and JPEG Git blob hashes match the prepared assets. Actual attendee QR payloads and workflows are untouched.
- Updated cache version to refresh branding. The favicon is an optimized 128px raster and the social artwork a compressed 360×240 JPEG, not the original-resolution image. Live rendering remains unverified.

## Event Overview — Command Centre
- Rebuilt the event opening view with a photographic header, clear primary actions, four admission metrics, registration and staff gate panels, attendance ring, tier breakdown, volume bars, gate distribution, recent scan history, and a clearly qualified repeat-pattern audit. Event information is grouped in an expandable panel; destructive controls are separated.
- Existing registration/import, gate sharing/rotation, pass management, edit and delete handlers remain. Missing gate codes disable the scanner shortcut. Counts distinguish issued-pass admissions from scan records; zero and empty states are explicit. Refresh reloads records. No database changes or fake live indicators. Browser and authenticated production validation are outstanding.

## Create / Edit Event — Setup Studio
- Four labelled form sections, completion progress, schedule/time-zone context, live illustrative pass preview, dual-colour presets and aspect-preserving logo uploads. Includes cancel, busy/error states, validation, duplicate-submit protection and route guards.
- Existing authenticated create/update fields retained. Branding remains browser-local; preview is not a real QR credential. No database migration. Production browser rendering and authenticated save tests remain outstanding.

## Organiser Account Centre
- Added authenticated #/profile route, account menu and workspace navigation. Editable display name, organisation, HTTPS website and bio use Supabase Auth user metadata (demo uses local storage). Read-only authentication details, sign-out and event activity totals use existing access controls. No schema migration or public profile exposure. Production authentication and browser rendering require verification.

## Account Centre V2
- Redesigned profile cover, identity card, section navigation, saved-profile completeness meter, unsaved-change indicator, responsive form and account panels. Existing auth persistence and activity queries retained. Completion is based on four optional saved fields, not security verification. Source checks only; browser and production auth testing outstanding.

## Compact organiser profile
Removed decorative cover, reduced avatar and header size, tightened form and account panels while retaining existing profile controls and responsive layout. Source syntax checked; live browser verification outstanding.

## Minimal profile workspace
Removed redundant section navigation and standalone completion card; moved progress into editor, paired short fields, consolidated activity metrics and simplified account header. Existing save, reset, authentication and activity logic retained. Source checks only.

## Aurora shared header and footer
- Refined header navigation across organiser, scanner and pass shells; preserved organiser account mount and dynamic Home/Workspace label, added icon-led active navigation and compact portal tags. The attendee pass's current nav item is not a link, so it cannot drop the active credential token by self-navigation.
- New compact footer with gradient signature, existing support email, author credit and responsive layout. Print hides the shared shell. No new tracking, claims of live status or backend changes. Source checks completed; browser deployment validation outstanding.

## Responsive Gate Scanner
- Added gate-only responsive CSS, compact mobile join form, tablet/desktop scanner grid, short-landscape mode, safe-area spacing, contained video, labelled controls outside camera, scrollable result/search panels, keyboard focus and reduced motion. Capability-based flashlight/camera switching, image-element photo fallback and cancellation of late camera streams. Existing RPCs unchanged. Physical-device/browser visual tests outstanding.

## Gate Terminal 2.0
Replaced the complete gate body with a standalone dark terminal layout, new join form, scanner camera panel, manual fallback tools, event activity, result screen and minimal header/footer. Dedicated CSS replaces all legacy gate styles on this page. Added explicit camera pause/resume, manual count refresh and working event-bound scan retry without inline handlers. Offline admission remains blocked by existing RPC flow. Source syntax and required DOM hooks verified; real browsers and hardware not tested.

## Event lifecycle & multi-day release
- Editable templates, start/end validation, copy-as-new draft, lifecycle labels and filters, publish/draft/archive/restore controls, daily first admission summary.
- Migration adds three columns, constraints and column grants; both QR and manual admission use the updated gp_admit. Existing owner RLS and single-entry uniqueness preserved. Legacy missing end remains ongoing. Apply migration before production use. Browser and SQL execution pending.

## Manual admission / single-entry repair
- Repair deployed gp_gate_admit and gp_scan RPCs; remove obsolete five-argument gp_admit overload with RESTRICT, retain internal six-argument helper and atomic first-scan index, preserve lifecycle restrictions and data.
- Find attendee: prevent stale search responses, allow 15 seconds for ID confirmation, explicit manual success/duplicate feedback and clear migration error. No offline production admission. Local demo uses shared QR/manual logic. Wallet refreshes on focus/reconnect and demo storage change; online polling retained.
- Required Supabase migration: migrations/20261210_manual_admission_fix.sql. Production SQL execution and real-device tests pending.

## Programme Studio & capacity controls
- Dedicated session route with CRUD, chronological day grouping, schedule bounds, venue/speaker/notes, and owner-only RLS. Sessions are planning records; no session-specific QR admission.
- Optional event max_attendees, issued/remaining display, frontend preflight, serialized database triggers for pass issuance and capacity/schedule edits. Existing events unlimited; duplicates retain capacity but not agenda. Removed unsafe production-to-local issuance fallback. Existing QR lock and messaging untouched.
- Migration: migrations/20261210_sessions_capacity.sql, after manual admission repair. Production SQL and browser verification pending.

## Registration Studio
- Public dark registration page and private receipt status page; configurable required/unique custom fields; Supabase owner-only application review with Realtime and polling.
- Transactional approval issues one Standard pass through existing capacity enforcement; rejection issues none. No messaging changes. Public registration defaults closed; fields lock after first submission. Unique rules cover public applications only; pending requests do not reserve capacity.
- Migration: migrations/20261210_public_registration.sql after sessions/capacity. SQL deployment and browser validation pending.

## Registration Portal — Aurora redesign
- Rebuilt the public registration and receipt pages with a responsive two-column dark layout, CSS-only animated ticket artwork, event metadata, required-field progress, accessible controls, application journey, and distinct approval/rejection states.
- Private receipt copy and status polling remain; unchanged status no longer replaces the pass link every five seconds. Existing Supabase RPCs, uniqueness rules, approval decisions, and organiser UI are unchanged. No new migration is needed for this visual update.
- Motion preferences supported; source-level and mocked-flow checks are not a substitute for live browser validation.

## Registration review — application inbox
- Dedicated `#/e/<event-id>/registrations/review` route; settings loads counts only. Server-side 25/50/100-row pagination, status filters, name/contact/custom-field search, stable sorting, direct page navigation, full detail dialog and explicit final decision confirmation.
- Existing atomic review RPC, owner RLS, Realtime and five-second polling preserved. Directory selects no receipt hashes or pass tokens. Existing 50,000-application queue limit remains. No SQL migration needed; production performance depends on Supabase resources.

## Editable registration fields after first application
- Removed UI and server blanket lock. All field controls remain available; counts no longer redraw the form on first submission. New required fields are prospective.
- Owner-only form revision snapshots preserve original field labels and removed answers in review details. Current-field search remains unchanged.
- Unique rule changes backfill historical nonempty answers when newly enabled or when type changes; conflicts reject the edit. Disabling/removing a rule releases its derived reservations.
- Required migration: `migrations/20261210_registration_field_updates.sql` after public registration. Existing answers, passes, receipts and decisions remain intact.

## Registration review directory refinement
- Six-column table with roll/enrollment number, using original form definitions for renamed or removed fields. Missing answers display a dash; no fabricated roll numbers.
- Default 10 rows per page, with 25/50/100 alternatives. Server-side pagination, filters and review actions retained.
- Dark gradient header, improved metrics, roll-number chips, issued-pass indicators, responsive horizontal scrolling, subtle row transitions and reduced-motion support.
- No new SQL migration; requires the previously supplied registration field updates migration.

## Compact registration data console
- Redesigned All registrations header, compact KPI cards, count-bearing status tabs and streamlined search/sort controls.
- Unified Attendee records panel with six columns, 12px table typography, compact rows, two-line timestamps, match count, and optional Comfortable density. Mobile horizontal scrolling and reduced-motion support retained.
- No database changes. Existing review decisions, roll numbers, pagination, and Realtime remain intact.

## Programme Studio
- Dedicated responsive timeline and cards, date/status filters, local search, session metrics, duration and timezone information, create/edit/duplicate/delete dialogs, refresh, error and empty states, reduced-motion support.
- Existing Supabase session CRUD and schedule guard preserved. Explicit demo only; no production fallback to local data. No SQL changes.

## Multi-organiser collaboration
- Event Team & access workspace, verified-email invitations inbox, seven-day expiry, acceptance/decline, cancellation and removal, shared event library and owner/co-organiser labels.
- Database-authoritative RLS and RPC access, owner-only destructive event and team controls, automatic gate code rotation on member removal. Existing capacity, schedule, registration rules preserved. Requires new multi-organiser SQL migration.

## Role-based event access
- Five assignable member roles; owner remains immutable. Invite role selection, owner-only role changes and role-aware event navigation, scoped summary dashboards.
- Restricted event column grants prevent direct gate-code reads. Database RLS, registration RPC and capacity/session guards enforce capabilities; existing shared-code scanner remains bearer-authorized. Role downgrade from gate-enabled to non-gate rotates code.
- Required migration: `migrations/20261210_role_based_access.sql`. Existing members/invites keep their roles; browser reload needed after coordinated deployment.


## What has been updated and why?

Consolidated release inventory. The existing redesigns below were retained rather than rebuilt; the latest release additionally improves filter reset, scan-sync feedback, monochrome printing and static caching.

| Updated module | What has changed | Why it was updated |
| --- | --- | --- |
| Homepage | Minimal animated dark landing, product walkthrough and authentication | Improve first impressions and brand identity |
| Navbar | Responsive shared navigation and account menu | Simplify navigation across the platform |
| Footer | Compact brand, product links, support contact and developer attribution | Maintain a clean professional appearance |
| Organiser workspace | Sidebar dashboard, role-aware navigation and event metrics | Simplify event operations |
| Event library | Event cards, search, lifecycle filter, sorting, admission progress and new Reset filters action with accessible result count | Manage multiple events efficiently |
| Event dashboard | Command centre, registration, gate, capacity, agenda, analytics and event information sections | Improve operational visibility |
| Event creation | Sectioned setup form, validation, schedule and illustrative pass preview | Simplify event setup |
| Gate scanner | Responsive Gate Terminal 2.0, camera controls, manual admission and confirmed scan verdicts | Improve gate staff workflow |
| Digital pass page | Dark attendee wallet, status, QR enlargement, countdown and sharing | Provide an accessible attendee experience |
| Pass management | Searchable directory, filters, pagination, selection and explicit action scope | Manage large attendee lists efficiently |
| Print Badges (PDF) | Four signature passes per A4 portrait sheet; browser Print / Save as PDF | Reduce paper usage and improve physical credentials |
| Ink-saving mode | Optional white-background monochrome badges; latest update removes decorative image and colour accents while retaining QR and credential text | Reduce ink consumption |
| Live analytics | Realtime scan inserts, non-overlapping five-second polling and new stale/recovered status on dashboard and pass management | Avoid misleading users when scan refresh fails |
| Bug fixes | Event loading, filtering, stale navigation, rendering and refresh feedback corrections | Improve stability |
| PWA cache | Version 35; manifest precaching; runtime cache restricted to public shell/static assets with current-cache fallback and nonfatal write errors | Load refreshed assets without caching authentication callbacks or arbitrary endpoints |
| Registration & sessions | Editable form revisions, roll number directory, 10-row registration pagination and programme studio | Improve registration review and event planning |
| Collaboration & access | Multi-organiser access, server-enforced roles, direct invitation links, copy and prefilled email | Share event access with authorised accounts |

### Release verification

- Existing implementation source inspected for all 15 requested modules. New JavaScript source parse checks passed.
- Cache eligibility checks with simulated URLs passed for public shell, manifest and art, and excluded authentication query callbacks, API paths, other origins, authorised requests, POST requests and out-of-scope paths.
- Existing SQL migrations and server-side QR admission rules are unchanged. No additional database migration is required by this refinement.
- Scan freshness applies to scan records only; refresh the page for changes to the attendee roster. Network failures keep the last loaded records and display a warning.
- No new browser rendering, real-camera, physical print, Supabase authentication or production deployment verification was performed.
