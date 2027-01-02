<div align="center">
  <img src="assets/img/logo.png" width="112" alt="EntryGo logo" />
  <h1>EntryGo</h1>
  <p><strong>Great events. Seamless entry.</strong></p>
  <p>One workspace for event operations, digital credentials and real-time gate admission.</p>
  <p>
    <a href="https://entrygo.live/">Explore EntryGo</a> ·
    <a href="https://entrygo.live/gate/">Gate Terminal</a> ·
    <a href="#quick-start">Self-host</a> ·
    <a href="UI-UX-UPDATE-REPORT.md">Release notes</a>
  </p>
  <p>
    <img alt="HTML CSS JavaScript" src="https://img.shields.io/badge/Frontend-Vanilla_JS-171f2b?style=flat-square&logo=javascript&logoColor=F7DF1E" />
    <img alt="Supabase PostgreSQL" src="https://img.shields.io/badge/Backend-Supabase-171f2b?style=flat-square&logo=supabase&logoColor=3ECF8E" />
    <img alt="Progressive web app" src="https://img.shields.io/badge/Experience-PWA-171f2b?style=flat-square" />
    <img alt="MIT License" src="https://img.shields.io/badge/License-MIT-171f2b?style=flat-square" />
  </p>
  <sub>Designed and developed by <a href="https://www.shahdhairyah.in/">Shah Dhairya</a> · <a href="https://github.com/shahdhairyah">@shahdhairyah</a></sub>
</div>

---

> **Release note · 10 December 2026:** Event duplication, lifecycle controls, editable templates, multi-day scheduling and the manual-admission repair are included in the current source. Session planning and capacity limits are also included. Existing Supabase installations must apply the [manual admission repair](migrations/20261210_manual_admission_fix.sql), then the [sessions and capacity migration](migrations/20261210_sessions_capacity.sql). Production database execution and real-device verification are not confirmed by this repository update.

## Contents

[Overview](#overview) · [Product experience](#product-experience) · [Event lifecycle](#event-lifecycle) · [Admission engine](#admission-engine) · [Architecture](#architecture) · [Data model](#data-model) · [Quick start](#quick-start) · [Database upgrades](#database-upgrades) · [Operations](#operations) · [Security](#security-and-privacy) · [Troubleshooting](#troubleshooting) · [Repository](#repository-guide) · [Roadmap](#roadmap)

## Overview

EntryGo is an open-source, browser-based event entry management platform for college festivals, hackathons, conferences, workshops and community events. It connects registration lists, individually issued QR credentials and gate operations without requiring attendees to install an app or create an account.

The core principle is simple: **one pass, one accepted admission**. The QR contains a private pass URL backed by a cryptographically random token. A central PostgreSQL admission record, rather than the appearance of the QR, determines whether entry is accepted.

| Organiser workspace | Attendee wallet | Gate terminal |
| :--- | :--- | :--- |
| Create, schedule and manage events. | Open a private pass link. | Join using an event gate code. |
| Import registrations and issue passes. | Present a QR or printed credential. | Scan, search and verify identity. |
| Monitor admissions and manage the roster. | See the current admission status. | Receive an authoritative accept/reject verdict. |
| Account required | No account required | Event gate code required |

### From registration to admission

```mermaid
flowchart LR
    A["Create event"] --> B["Import or add attendees"]
    B --> C["Issue unique passes"]
    C --> D["Share or print"]
    D --> E["QR scan / ID-checked manual admission"]
    E --> F{"Server verdict"}
    F -->|First valid admission| G["Accept and lock pass"]
    F -->|Already used| H["Reject repeat entry"]
    F -->|Invalid or closed| I["Reject admission"]
    G --> J["Update wallet and analytics"]
```

## Product experience

The current interface uses a cohesive dark design, responsive layouts, purposeful animation and dedicated workspaces for each role. The table describes implemented source features, not a claim that every feature has passed production testing.

| Module | Capabilities |
| :--- | :--- |
| Public homepage | Minimal animated landing, product explanation, authentication and responsive navigation |
| Shared brand shell | QR-ribbon identity, navigation, compact footer, dark theme and reduced-motion styles |
| Organiser workspace | Event library, summary metrics, search, sorting, lifecycle filters and account menu |
| Account centre | Editable display name, organisation, website and bio; saved-profile completeness and account details |
| Event setup studio | Create/edit form, live illustrative preview, artwork, colour presets, browser-local logo and branding |
| Event command centre | Event information, registration tools, gate credentials, admission overview, analytics and event actions |
| Event management | Duplicate as draft, publish, archive, restore, template selection and start/end scheduling |
| Session management | Individual agenda items, day grouping, speaker/venue, CRUD and schedule bounds |
| Event capacity | Optional issued-pass limit, remaining slots and server-side enforcement |
| Registration import | CSV/TSV, pasted spreadsheet rows, column detection, duplicate filtering and single-pass creation |
| Pass management studio | Search, tier/admission/dispatch filters, sorting, pagination, selection and explicit action scope |
| Distribution | Copy private links, CSV export and printable badges |
| Digital wallet | Responsive ticket, tier, status, countdown, QR enlargement, optional screen wake lock, sharing and print |
| Gate Terminal 2.0 | Camera scanning, photo decoding, name lookup, ID confirmation, retry, sound/vibration and gate statistics |
| Print badges | Badge Studio Pro with eight themes, five A4 print formats (1/2/4/6/8 per sheet; 4 recommended), shared credential details, measured text fitting, preflight and first-sheet test printing, typography, category styles, six patterns, custom colours, headings, taglines, cut guides, zoom, local saved designs and ink-saving mode |
| Live analytics | Admission counts, tier breakdown, gate distribution, scan activity, repeat patterns and daily summaries |
| Smart experience | Personalised welcome and admission milestones at 100, 500 and 1,000 |
| PWA | Installable web experience where supported, network-first asset cache and offline display fallback |

### Registration and pass issuance

Import a CSV or TSV file, paste rows from Excel/Google Sheets, or add an individual attendee. Review the detected name, contact and optional tier columns before issuing passes.

```csv
name,email,tier
Example Attendee,attendee@example.com,Standard
Example Volunteer,volunteer@example.com,Volunteer
Example Speaker,speaker@example.com,VIP
```

Phone numbers can be used instead of email. The importer stores one selected contact column, and filters duplicate name/contact combinations against the current roster. Supported built-in tiers include Standard, VIP, Volunteer and Backstage; imported custom tier labels are also supported.

The pass directory supports selected, filtered or all-event scopes for copying, exporting and printing. Attendee email and WhatsApp dispatch are temporarily unavailable. Share private pass links manually or export the attendee CSV. Team invitation emails and account authentication remain available.

### Physical credentials

| Print specification | Value |
| :--- | :--- |
| Paper | A4 portrait, 210 × 297 mm |
| Layout | 2 columns × 2 rows, four passes per sheet |
| Badge size | 93 × 136 mm |
| Page margin / gutter | 10 mm / 4 mm |
| QR area | 38 mm, black on white, four-module quiet zone |
| Styles | Signature colour design or ink-saving mode |
| Output | Browser print or Save as PDF |

The print preview groups passes into sets of four; the final sheet contains the remaining passes. Contact details are omitted. Long fields may be clipped to preserve the fixed layout. Use 100% scale, disable browser headers/footers and enable background graphics for the colour design. Verify physical QR readability before a large print run.

## Event lifecycle

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Upcoming: Publish before start
    Draft --> Ongoing: Publish during schedule
    Draft --> Completed: Publish after end
    Upcoming --> Ongoing: Start reached
    Ongoing --> Completed: End reached
    Upcoming --> Draft: Move to draft
    Ongoing --> Draft: Move to draft
    Completed --> Draft: Move to draft
    Draft --> Archived: Archive
    Upcoming --> Archived: Archive
    Ongoing --> Archived: Archive
    Completed --> Archived: Archive
    Archived --> Draft: Restore
```

| Status | Meaning | Admission |
| :--- | :--- | :--- |
| Draft | Configuration in progress | Blocked |
| Upcoming | Published, before scheduled start | Early admission allowed |
| Ongoing | Published, within schedule | Allowed |
| Completed | Scheduled end reached | Blocked |
| Archived | Retained for historical access | Blocked |

The database stores `draft`, `published` or `archived` in `lifecycle_mode`. Upcoming, ongoing and completed are derived from the schedule. Existing published events without an end date remain ongoing after their start; set an end date to close them automatically.

### Templates and duplication

| Template | Default duration | Purpose |
| :--- | ---: | :--- |
| Hackathon | 24 hours | Coding and innovation competitions |
| Conference | 8 hours | Summits, seminars and workshops |
| College fest | 48 hours | Campus cultural and technical events |
| Custom | Editable | Any event format |

Templates apply editable defaults for name, artwork, colours and duration. Duplicate an event to reuse its configuration as a new draft, with a new event ID and gate code. Attendees, tokens and scan history are not copied. Browser-local branding is available only on the same device/browser.

### Multi-day events

Start and end date/time fields support events spanning multiple calendar dates. The event dashboard groups first admissions by date in the viewing device's time zone. A multi-day event still uses **one admission per pass for the entire event**, not daily re-entry or session-specific access.

## Admission engine

### QR and manual entry share the same lock

```mermaid
sequenceDiagram
    participant G as Gate terminal
    participant R as Gate RPC
    participant P as PostgreSQL
    participant W as Attendee wallet
    G->>R: QR token or selected attendee ID + gate code
    R->>P: Validate event, pass and lifecycle
    P->>P: Atomic first-scan insert
    alt First accepted admission
        P-->>R: ok + time + gate + counts
        R-->>G: ENTRY ACCEPTED
    else Already admitted
        P-->>R: dup + original admission
        R-->>G: ALREADY ADMITTED
    else Invalid or closed
        P-->>R: Rejection status
        R-->>G: Do not admit
    end
    W->>P: Refresh private pass status via RPC
    P-->>W: checked_in_at + gate
    Note over W: Used pass keeps its QR visible with an admitted status
```

Both `gp_scan` and `gp_gate_admit` call the same internal six-argument `gp_admit` function. The partial unique index `gp_scans_first_once` allows at most one accepted scan per pass. The atomic insert uses `ON CONFLICT (pass_id) WHERE is_first DO NOTHING`; concurrent gate requests cannot both record a first admission while that index is intact.

The attendee wallet keeps the ticket and QR visible after the next successful status refresh (normally five seconds while visible), and displays the recorded admission time and gate. Keeping the QR visible does not permit re-entry: the server-side first-admission constraint still rejects repeat scans and returns the original admission details.

### Gate verdicts

| Result | Operator action |
| :--- | :--- |
| `ok` — Entry accepted | Admit the attendee; pass is consumed |
| `dup` — Already admitted | Do not admit again; inspect first admission |
| `wrong_event` | Check the attendee's event |
| `unknown` | Verify the credential or attendee record |
| `bad_code` | Obtain the current gate code |
| `event_closed` | Contact the organiser; admission is disabled |
| Network / RPC error | No admission confirmed; reconnect and verify status |

Manual fallback: select **Find attendee**, search at least two characters, choose the correct attendee, click **Admit**, verify their ID, then confirm within 15 seconds. No production admission is accepted offline. Local demo admission is a separate browser-only simulation.

## Architecture

```mermaid
flowchart TB
    subgraph Browser["Browser / static frontend"]
        O["Organiser SPA"]
        W["Digital pass wallet"]
        G["Gate terminal"]
        C["Shared core, CSV and QR modules"]
        S["Service worker / local cache"]
        O --> C
        W --> C
        G --> C
        S -.-> O
        S -.-> W
        S -.-> G
    end
    subgraph Backend["Supabase"]
        A["Auth / Google or email"]
        R["PostgREST / RPC"]
        D[("PostgreSQL + RLS")]
        L["Realtime"]
        A --> D
        R --> D
        D --> L
    end
    O --> A
    C --> R
    L --> O
```

| Layer | Implementation |
| :--- | :--- |
| Frontend | HTML5, CSS3, native JavaScript modules; no bundler |
| Authentication | Supabase Auth; Google OAuth on the hosted configuration, optional email magic links when configured |
| Backend | Supabase PostgREST and PostgreSQL RPCs |
| Persistence | PostgreSQL tables, constraints, indexes and RLS |
| QR generation | Vendored qrcode-generator |
| QR decoding | Browser camera/image input and vendored jsQR |
| Live data | Supabase Realtime plus organiser polling; gate and wallet status polling |
| PWA | Web app manifest, service worker, network-first caching |
| Deployment | Static hosting over HTTPS; no separate application server required |

### Application routes

| Route | Access | Purpose |
| :--- | :--- | :--- |
| `/` | Public / organiser | Landing and authenticated workspace |
| `/#/new` | Organiser | Create event |
| `/#/profile` | Organiser | Account centre |
| `/#/e/{event-id}` | Owner, admin or authorised staff | Command centre |
| `/#/e/{event-id}/edit` | Owner, admin or co-organiser | Edit event |
| `/#/e/{event-id}/duplicate` | Owner, admin or co-organiser | Copy configuration |
| `/#/e/{event-id}/passes` | Owner, admin, co-organiser or registration manager | Attendee directory |
| `/#/e/{event-id}/sessions` | Owner, admin, co-organiser or programme manager | Session agenda |
| `/gate/` | Gate code | Gate terminal |
| `/p/#<token>` | Private token | Individual digital pass |

## Data model

```mermaid
erDiagram
    AUTH_USERS ||--o{ GP_EVENTS : owns
    GP_EVENTS ||--o{ GP_PASSES : issues
    GP_EVENTS ||--o{ GP_SCANS : records
    GP_PASSES ||--o{ GP_SCANS : receives
    GP_EVENTS {
        uuid id PK
        uuid owner_id FK
        text name
        text club
        timestamptz starts_at
        timestamptz ends_at
        text lifecycle_mode
        text event_template
        text venue
        text gate_code UK
    }
    GP_PASSES {
        uuid id PK
        uuid event_id FK
        text token UK
        text name
        text contact
        text tier
    }
    GP_SCANS {
        bigint id PK
        uuid event_id FK
        uuid pass_id FK
        boolean is_first
        text gate
        text device
        timestamptz scanned_at
    }
```

The diagram shows the principal fields; see [schema.sql](schema.sql) for complete definitions, defaults, permissions and constraints.

| RPC | Responsibility |
| :--- | :--- |
| `gp_pass(p_token)` | Read a single token-authorised pass and admission status |
| `gp_gate_join(p_code)` | Resolve event and initial counts using a gate code |
| `gp_scan(p_code, p_token, p_gate, p_device)` | Validate QR and request admission |
| `gp_gate_find(p_code, p_query)` | Search attendee names with masked contact hints |
| `gp_gate_admit(p_code, p_pass, p_gate, p_device)` | Request manual admission for a selected pass |
| `gp_gate_stats(p_code)` | Read gate counts and recent activity |
| `gp_rotate_code(p_event)` | Rotate the event owner's gate code |
| `gp_admit(p_event, p_pass, p_name, p_gate, p_device, p_tier)` | Internal atomic admission helper; not a public client RPC |
| `gp_counts(p_event)` | Internal event counts helper |

## Quick start

### 1. Clone and serve

```bash
git clone https://github.com/shahdhairyah/EntryGo.git
cd EntryGo
python3 -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000). No npm install or build command is required. Do not open HTML directly via `file://`, because module loading and browser APIs may fail.

### 2. Configure your own Supabase project

1. Create a project in [Supabase](https://supabase.com/dashboard).
2. For a fresh database, run the complete [schema.sql](schema.sql) in SQL Editor. For an existing EntryGo database, use the targeted migration below instead.
3. Edit [config.js](config.js) with your own project URL and public anon key.
4. Enable your chosen authentication providers in Supabase.
5. Set the Site URL and permitted Redirect URLs to your own deployment and development origins.

Example configuration (replace placeholders; never commit privileged credentials):

```js
window.GATEPASS = window.ENTRYGO = {
  supabaseUrl: "https://YOUR_PROJECT.supabase.co",
  supabaseAnonKey: "YOUR_PUBLIC_ANON_KEY",
  emailSignIn: false,
  googleSignIn: true
};
```

Google sign-in requires a configured OAuth provider and authorised callback URL. Email magic links require the email provider and suitable email delivery configuration. For local-only experimentation, use the unconfigured/demo path with no real attendee data; do not use demo mode for actual events.

### 3. Deploy

| Host | Setup |
| :--- | :--- |
| GitHub Pages | Settings → Pages → Deploy from branch → main / root |
| Netlify | Import repository; publish the root; no build command |
| Vercel | Import repository as a static site; no build command |

Use HTTPS in production for camera and other secure-context APIs. Configure the correct Supabase redirect URLs, including the deployed subpath when hosting under a repository name. Free-tier quotas, pausing and authentication email limits depend on the current provider plan; check them before an event.

## Database upgrades

> **Event creation repair (15 December 2026):** After the role-based access migration, run [20261215_event_creation_rls_fix.sql](migrations/20261215_event_creation_rls_fix.sql) in the Supabase SQL Editor. It restores direct owner visibility for `INSERT ... RETURNING`, preserves authenticated-only event creation, retains shared-role checks and does not grant access to gate codes. Existing records remain unchanged. No RLS disabling is needed. After applying it, retry the existing create form while signed in; do not create duplicate events if the first attempt actually succeeded.

> [!IMPORTANT]
> Existing installations must run [20261210_manual_admission_fix.sql](migrations/20261210_manual_admission_fix.sql), then [20261210_sessions_capacity.sql](migrations/20261210_sessions_capacity.sql) in Supabase SQL Editor (skip the earlier migration if already applied). Then run [20261210_public_registration.sql](migrations/20261210_public_registration.sql). Then apply [20261210_registration_field_updates.sql](migrations/20261210_registration_field_updates.sql) to enable post-submission form editing. A GitHub deployment alone cannot update PostgreSQL functions.

| Migration | Purpose |
| :--- | :--- |
| [Event lifecycle](migrations/20261210_event_lifecycle.sql) | Adds end time, lifecycle mode, template and schedule constraints |
| [Manual admission repair](migrations/20261210_manual_admission_fix.sql) | Includes lifecycle changes, replaces gate RPCs and removes the obsolete five-argument admission overload |
| [Sessions and capacity](migrations/20261210_sessions_capacity.sql) | Adds owner-only session records, event capacity and database enforcement |
| [Public registration](migrations/20261210_public_registration.sql) | Custom forms, unique values, pending applications and transactional approval |

The manual admission repair includes the lifecycle upgrade; apply sessions/capacity and then public registration. These migrations are designed to be rerunnable and preserve existing records. Back up your database and test in a staging project first.

The manual-admission repair resolves the error `function public.gp_admit(uuid, uuid, text, text, text) is not unique` by using explicit six-argument calls and removing the obsolete signature with `RESTRICT`. It retains the first-admission unique index and revokes direct client access to the internal helper. No additional QR-lock column is required.

### Apply and verify

1. Open your Supabase project → SQL Editor → New query.
2. Paste the complete latest migration and run it.
3. If it fails due to a custom dependency, inspect that dependency; do not use CASCADE to force removal.
4. Refresh the website and test with a disposable event and pass.

Read-only SQL checks:

```sql
-- Expect the six-argument helper, not the obsolete five-argument overload.
select oid::regprocedure as signature
from pg_proc
where pronamespace = 'public'::regnamespace
  and proname = 'gp_admit';

-- Confirm the partial unique first-admission index.
select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'gp_scans'
  and indexname = 'gp_scans_first_once';

-- Expect zero rows: no pass has multiple accepted admissions.
select pass_id, count(*) as accepted_count
from public.gp_scans
where is_first
group by pass_id
having count(*) > 1;
```

These queries inspect database state; they do not perform admission or modify data.

## Operations

### Organiser checklist

- [ ] Create an event, confirm schedule and publish it.
- [ ] Import a small sample roster and review generated credentials.
- [ ] Confirm the gate code and distribute it only to authorised staff.
- [ ] Test QR and manual admission with two devices, including a repeated attempt.
- [ ] Confirm the wallet locks after admission and dashboard counts agree.
- [ ] Verify camera permissions, mobile layout, connectivity and print output.
- [ ] Check database availability, quotas and backup/recovery procedures.
- [ ] Rotate the gate code if exposed; archive the event after completion.

### Gate staff playbook

Use a supported browser such as Chrome or Safari over HTTPS. Join the event with its current gate code, choose a meaningful gate name, and start the camera. For a damaged screen or unavailable camera, use photo decoding or ID-checked name lookup. Never treat an offline cache, screenshot or local demo verdict as proof of real admission.

### Validation status

Source-level checks and local simulations have covered lifecycle boundaries, duplicate configuration, daily admission counts, manual-to-QR and QR-to-manual rejection, invalid event/code handling, and the four-up print grouping. The release report records the individual checks.

Production Supabase migration execution, authenticated end-to-end tests, cross-device concurrency tests, browser compatibility, physical QR scanning and PDF pagination are still to be verified. No independent security audit, load-test benchmark or uptime guarantee is claimed.

## Security and privacy

EntryGo's security model relies on database constraints, event ownership, private tokens and gate-code-authorised RPCs, not frontend controls alone.

- **Random credentials:** production pass tokens are generated from 24 random bytes (192 bits). Gate codes are separate eight-character credentials. Treat both as secrets.
- **Owner isolation:** RLS policies restrict organiser access to their own event records. The public gate functions check the gate code; attendee lookup is token-authorised.
- **Single-entry integrity:** a partial unique index enforces at most one accepted scan per pass. Manual admission uses the same helper as QR scanning.
- **Lifecycle enforcement:** draft, archived and completed events cannot admit through the updated server functions.
- **Public configuration:** the Supabase anon key is intended for browser use with appropriate RLS and grants. Never expose a service-role key, database password or OAuth client secret.
- **Data handling:** events store organiser ownership and scheduling; passes store name, selected contact, tier and token; scans store time, gate, device and first/repeat status. Deleting an event cascades to its passes and scans.
- **Privacy boundary:** the current `gp_pass` response includes the selected contact field, although the wallet does not display or retain it in its normalised cache. Do not share pass links publicly. Gate name search masks contact hints.
- **Local state:** branding, dispatch markers, demo records and cached wallet details may be browser-local. Clear shared-device data after use. Offline cached details are not authoritative.

Known limitations: gate staff use a shared event credential rather than individual staff accounts; tier labels do not independently enforce access zones; the legacy QR activation fields are not enforced by the admission RPC. Admission records can be deleted by authorised owners under existing policies, so the lock is not an immutable audit ledger. Review access policies, token exposure, rate limiting, retention and recovery before high-risk deployments.

Report suspected security issues privately to the maintainer rather than publishing live tokens, gate codes or attendee data in a public issue.

## Troubleshooting

| Symptom | Resolution |
| :--- | :--- |
| Manual admission: function is not unique | Apply the latest manual-admission SQL migration and refresh |
| Event form reports missing schedule fields | Apply the latest migration; verify the three new columns |
| Gate code mismatch | Confirm the event and obtain the current code |
| Camera unavailable | Use HTTPS, grant permission, try a supported browser or photo/name fallback |
| Pass shows cached status | Reconnect and refresh; staff must verify online |
| QR remains visible after admission | Wait for the next successful refresh or reopen the pass; the server record determines admission |
| Sign-in redirects incorrectly | Check Supabase Site URL, Redirect URLs and OAuth provider settings |
| New design not visible | Hard-refresh; check the deployed commit and service worker cache |
| Print layout differs | Select A4 portrait, 100% scale, no headers/footers; test before bulk printing |

## Repository guide

```text
EntryGo/
├── index.html                  # Landing + organiser workspace
├── gate/index.html             # Gate Terminal
├── p/index.html                # Digital attendee wallet
├── config.js                   # Public Supabase configuration
├── schema.sql                  # Complete database setup
├── migrations/
│   ├── 20261210_event_lifecycle.sql
│   ├── 20261210_manual_admission_fix.sql
│   └── 20261210_sessions_capacity.sql
├── assets/
│   ├── css/                    # Shared themes, workspace, wallet, gate styles
│   ├── js/
│   │   ├── core.js             # Shared utilities and RPC client
│   │   ├── organiser.js        # Event, profile, pass and print operations
│   │   ├── gate.js             # Gate verification workflow
│   │   ├── pass.js             # Wallet and status synchronisation
│   │   ├── scanner.js          # Camera and QR decoding
│   │   ├── csv.js              # Registration parsing and export
│   │   ├── experience.js       # Countdown and milestone helpers
│   │   └── local-backend.js    # Browser-only demo
│   ├── img/                    # Brand identity
│   ├── art/                    # Event artwork
│   └── fonts/                  # Local fonts
├── vendor/                     # Vendored dependencies and licences
├── manifest.json               # PWA metadata
├── sw.js                       # Asset caching
├── UI-UX-UPDATE-REPORT.md       # Implementation and release history
├── LICENSE
└── README.md
```

## Roadmap

The following are proposed enhancements, not current features:

| Area | Potential enhancement |
| :--- | :--- |
| Event operations | Per-day or session-specific admission policies |
| Staff management | Individual staff accounts, role permissions and revocable credentials |
| Security | Rate limits, immutable audit events and privacy-minimised RPC responses |
| Attendee experience | Calendar integration and optional wallet integrations |
| Analytics | Event comparisons, advanced reports and verified export workflows |
| Quality | Automated browser, database concurrency and accessibility regression tests |

## Contributing

Fork the repository, reproduce the issue using synthetic data, make a focused change and submit a pull request describing the behaviour, verification steps and any SQL migration requirements. Preserve the shared admission invariant and RLS boundaries. Do not include production credentials, attendee lists or private pass links.

For implementation history, read the [UI/UX update report](UI-UX-UPDATE-REPORT.md). For bugs and feature proposals, use [GitHub Issues](https://github.com/shahdhairyah/EntryGo/issues).

## License and credits

EntryGo is distributed under the [MIT License](LICENSE). Third-party libraries and fonts retain their respective licenses; see [vendor/LICENSES.md](vendor/LICENSES.md).

---

<div align="center">
  <img src="assets/img/logo.png" width="48" alt="EntryGo" />
  <h3>Build the event. Own the experience.</h3>
  <p><a href="https://entrygo.live/">entrygo.live</a> · <a href="https://www.shahdhairyah.in/">Shah Dhairya</a> · <a href="https://github.com/shahdhairyah/EntryGo">GitHub</a></p>
  <sub>EntryGo · Open-source event entry management · 2026</sub>
</div>

## Session management and event capacity

Apply [sessions and capacity migration](migrations/20261210_sessions_capacity.sql) **after** the manual-admission migration. Organisers can create, edit and delete scheduled sessions (title, start/end, venue, speaker and notes) from the event sidebar. Sessions must fit the event schedule; parallel sessions are allowed. They are agenda records, not independent admission permissions. Event capacity is an optional maximum issued-pass count (1–1,000,000); blank means unlimited. Database triggers serialize issuance and reject over-capacity inserts, prevent lowering capacity below issued passes, and prevent event schedule edits that exclude sessions. Existing events remain unlimited. Duplicates copy capacity but not sessions. CSV imports use existing batches of 100; a concurrent limit change can stop a later batch, leaving earlier successful batches intact. Production insert failures no longer fall back to fake local passes. Demo capacity is browser-local, not cross-device authoritative. No change to single-entry QR admission or messaging. Production SQL execution and browser validation remain pending.

## Public registration & approval

Apply [public registration migration](migrations/20261210_public_registration.sql) **after** the sessions/capacity migration. Apply the newer migrations in order, including payment and pass-type migrations, then apply [registration approval mode](migrations/20261231_registration_approval_mode.sql). From an event, choose **Public registration**, configure fields and unique constraints, save and enable the form, select **Manual approval** or **Automatic approval**, then share the generated `/register/#<event-id>` link. Attendees submit without organiser login and receive a private status link. Manual mode keeps new applications pending until an authorised organiser accepts or rejects them. Automatic mode immediately approves new applications: free registrations receive a pass in the same database transaction, while paid registrations reserve event and pass-type capacity and receive a pass only after verified payment. Existing applications are not changed when the mode is switched. Approval and pass issuance remain transactional, capacity-aware and idempotent. No email or WhatsApp delivery is added.

Form types: text (including roll/enrollment numbers), email, phone, number, dropdown and long text. Full name is always required. Organisers choose required/unique flags; unique fields must be required and cannot be long text. Email ignores case, unique phone fields require international +country-code format and ignore punctuation, short text ignores case and repeated whitespace, numeric values are canonicalized. Uniqueness is per public form/event across all application statuses, not across manual/CSV passes. Rejected applications reserve unique values. Form fields remain editable after submission. Each application retains its original form revision and answers. New required fields affect future submissions only. Enabling or changing a unique rule checks historical nonempty answers across all statuses; incompatible or duplicate historical values reject the edit. Disabling/removing a unique rule releases its derived reservations. Pending applications do not reserve capacity; decisions are final and existing events start with registration disabled. Maximum 20 custom fields and 50,000 applications per event. No CAPTCHA or identity verification is included; add abuse protection before high-volume public launch. Receipt secrets are hashed in the database and must be saved by attendees; no recovery by email/phone. Registration requires real Supabase, not demo mode. Production SQL execution, concurrency and browser testing remain pending.

### Editable registration fields
Run the [field updates migration](migrations/20261210_registration_field_updates.sql) after public registration, during a quiet period. It snapshots existing definitions, adds submission revision references and updates the configuration and submission RPCs. Existing answers, receipts, review statuses and passes are preserved. Older open forms must reload after a revision change. Historical removed fields remain visible in individual application details; custom-field search uses the current form. Always apply this migration after the older public registration migration.

### Registration review directory
The application inbox defaults to 10 records per page (10/25/50/100 selectable). A dedicated Roll number column recognizes roll/enrollment keys and labels from each submission's saved form revision, preserves leading zeros, and shows a dash when no matching answer exists. Current-page answers are fetched to derive the roll number and discarded from list state; full details remain owner-only. The refreshed dark directory includes staggered row transitions and reduced-motion support.

The review directory uses compact 12px table typography by default, with an optional Comfortable density control, live status counts, a matched-record counter, and two-line submission timestamps. Density changes are presentation-only; page size remains 10 by default.

### Programme Studio — sessions
Open `#/e/<event-id>/sessions` for timeline or card-based agendas, date/status filters, search by title/venue/speaker/notes, session totals, and create/edit/duplicate/delete dialogs. Duration shortcuts and local-time validation use existing schedule bounds. Session statuses update locally every 15 seconds; Refresh reloads Supabase. Existing session data and owner RLS remain unchanged; sessions are not separate admission permissions. No new migration beyond the existing sessions/capacity migration.

### Event teams and access

For existing installations, apply the [collaboration migration](migrations/20261210_multi_organiser.sql), [role-based access](migrations/20261210_role_based_access.sql), [event creation fix](migrations/20261215_event_creation_rls_fix.sql) and [payment readiness](migrations/20261216_cashfree_payment_ready.sql) in order before [protected administration](migrations/20261218135301_protected_event_admin.sql). Fresh installations include these changes in [schema.sql](schema.sql).

The event creator stays Owner. On EntryGo, new events and duplicates also have one protected Admin. Both have full event access, including pricing, membership changes, gate rotation and deletion. Payment safeguards still apply. If the admin creates an event, one **Owner & Admin** row represents both roles. Earlier events keep their original teams. Neither role can be invited, removed, reassigned or downgraded.

To configure your own deployment, sign in with your intended admin and verify that account first. Add the following statement immediately after the protected administration migration's `begin;`, substituting your own verified email. Run the migration as the database operator.

```sql
set local entrygo.event_admin_email = 'admin@example.org';
```

The migration resolves the verified account once and sets its UUID as the default for future events. A missing or ambiguous account aborts the transaction. Without an explicit setting, the migration preserves an existing binding and leaves a fresh database unbound. Keep `eventAdminEmail` in `config.js` in sync for the creation notice, or remove the notice setting when unbound. The browser cannot assign access. Before deleting a bound Auth user, a database operator must reassign the default and any events referencing that account.

Owners and admins can manage up to 100 invited team members and pending invitations combined. Co-organisers can view the roster and operate all modules, but cannot manage memberships, set pricing, rotate the gate code or delete events. Registration managers handle forms, reviews, passes and attendance. Programme managers handle sessions. Gate operators have scanner access. Viewers see a read-only summary. All roles see aggregate counts. Removing a member or revoking gate access rotates the shared gate code. Gate staff must reconnect.

Role changes are rechecked in an open organiser workspace every 10 seconds while visible; backend checks apply on each new request. Revoked data already downloaded remains outside server control. The migration intentionally restricts wildcard event reads and direct owner/gate-code writes, so deploy the matching frontend together with SQL. On migration failure, PostgreSQL rolls back the transaction. Never grant table-wide event SELECT to restricted accounts.

### Direct team invitation links
In **Team & access**, the owner or admin enters the account email, chooses a role and clicks **Create invitation**. The returned invitation has a unique direct link (`/#/invitations/<invitation-id>`); copy it or use **Email invite** to open a prefilled email in your mail app. Existing pending invitations have the same sharing controls. EntryGo does not automatically send email. Only the invited, verified account can retrieve and accept the invitation via the existing team RPCs. The link does not grant access by itself. Expired, cancelled, accepted and wrong-account links show an unavailable state. Acceptance opens the event under its assigned role. OAuth sign-in restores the direct route in the same tab; if an email magic link opens a different tab, reopen the original invitation link or use the invitation inbox. Resending to the same email for the same event updates the existing invitation and renews its seven-day expiry; the old direct link then points to that renewed invitation. No additional SQL migration is required beyond the role-based access migration. Production sign-in and acceptance testing is required after deployment.

## Payment-ready registration (Cashfree)

Event owners and admins can set the fee for future public applications. Free approvals and CSV/manual passes remain free; paid approvals reserve capacity until a verified payment. Existing pass and badge designs are unchanged. Apply the payment migration and configure the Edge Function before deploying this frontend. See [Payment setup and staging checklist](PAYMENTS-SETUP.md). Live collections are disabled until credentials and gateway activation are configured; refunds and individual organiser settlements are not included.
