<div align="center">

<img src="assets/img/logo.png" alt="EntryGo logo" width="96" />

# EntryGo

**Great events. Seamless entry.**

One workspace for event operations, digital credentials and real-time gate admission.

[Live site](https://entrygo.live/) · [Gate Terminal](https://entrygo.live/gate/) · [Quick start](#-quick-start) · [Release notes](UI-UX-UPDATE-REPORT.md)

![Frontend](https://img.shields.io/badge/Frontend-Vanilla_JS-171f2b?style=flat-square&logo=javascript&logoColor=F7DF1E)
![Backend](https://img.shields.io/badge/Backend-Supabase-171f2b?style=flat-square&logo=supabase&logoColor=3ECF8E)
![PWA](https://img.shields.io/badge/Experience-PWA-171f2b?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-171f2b?style=flat-square)

Designed and developed by [Shah Dhairya](https://www.shahdhairyah.in/) · [@shahdhairyah](https://github.com/shahdhairyah)

</div>

---

# How to read this document

This README is organised in three levels. Read as deep as you need.

| Level | Audience | Sections |
| ----- | -------- | -------- |
| **Level 1: High level** | Anyone: organisers, judges, recruiters, first-time visitors | What it is, who it's for, how it works, features |
| **Level 2: Professional** | Developers and event teams who want to run or deploy it | Quick start, configuration, deployment, operations, troubleshooting |
| **Level 3: Master** | Contributors, reviewers, security-minded engineers | Architecture, data model, admission engine, RPCs, security model, testing, roadmap |

**Table of contents**

- [Level 1: High level](#level-1-high-level)
- [Level 2: Professional](#level-2-professional)
- [Level 3: Master](#level-3-master)
- [Contributing](#-contributing) · [License](#-license-and-credits)

---

# Level 1: High level

## What is EntryGo?

EntryGo is an open-source, browser-based **event entry management platform** for college festivals, hackathons, conferences, workshops and community events.

It connects three things that are usually separate tools:

1. **Registration lists**, imported from CSV or spreadsheets.
2. **Individually issued QR credentials**, one unique pass per attendee.
3. **Live gate operations**, where staff scan and get an instant accept or reject verdict.

Attendees **do not install an app or create an account**. Organisers do not run a server. It is a static frontend backed by Supabase (PostgreSQL).

> **Core principle: one pass, one accepted admission.**
> The QR code holds a private pass URL backed by a cryptographically random token. The central database record, not the look of the QR, decides whether entry is accepted.

## Three experiences, one system

| Organiser workspace | Attendee wallet | Gate terminal |
| ------------------- | --------------- | ------------- |
| Create, schedule and manage events | Open a private pass link | Join with an event gate code |
| Import registrations and issue passes | Show a QR or a printed credential | Scan, search and verify identity |
| Monitor admissions and manage the roster | See live admission status | Get an authoritative accept/reject verdict |
| **Account required** | **No account required** | **Gate code required** |

## How it works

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

## Feature highlights

- **Event studio**: create events with templates (Hackathon, Conference, College fest, Custom), artwork, colour presets and multi-day schedules.
- **Bulk registration import**: CSV/TSV or pasted spreadsheet rows, automatic column detection, duplicate filtering.
- **Pass management**: search, filter by tier or dispatch state, paginate, and act on selected, filtered or all passes.
- **Distribution**: copy private links, export CSV, prefilled email/WhatsApp handoff, guided dispatch queue.
- **Digital wallet**: responsive ticket, countdown, enlargeable QR, wake lock, sharing and print.
- **Gate Terminal 2.0**: camera scanning, photo decoding, name lookup with ID confirmation, sound/vibration feedback.
- **Printable badges**: four-up A4 sheets with tier colours and an ink-saving mode.
- **Live analytics**: admission counts, tier breakdown, gate distribution, scan activity, daily summaries.
- **PWA**: installable where supported, with network-first caching.
- **Event lifecycle**: draft, publish, archive, restore and duplicate.

## Tech at a glance

| Layer | Choice |
| ----- | ------ |
| Frontend | HTML5, CSS3, native JavaScript modules (no bundler, no build step) |
| Backend | Supabase: PostgREST, PostgreSQL RPCs, Row Level Security |
| Auth | Supabase Auth (Google OAuth; optional email magic links) |
| QR | Vendored `qrcode-generator` (encode) and `jsQR` (decode) |
| Realtime | Supabase Realtime plus polling |
| Hosting | Any static host over HTTPS |

---

# Level 2: Professional

## 🚀 Quick start

### 1. Clone and serve locally

```bash
git clone https://github.com/shahdhairyah/EntryGo.git
cd EntryGo
python3 -m http.server 8000
```

Open <http://localhost:8000>. There is **no `npm install` and no build step**.

> ⚠️ Do not open the HTML files directly with `file://`. ES module loading and several browser APIs (camera, service worker) will fail. Always serve over HTTP locally and HTTPS in production.

### 2. Configure your own Supabase project

1. Create a project in the [Supabase dashboard](https://supabase.com/dashboard).
2. **Fresh database:** run the complete [`schema.sql`](schema.sql) in the SQL Editor.
   **Existing EntryGo database:** use the targeted migration in [Database upgrades](#database-upgrades) instead.
3. Edit [`config.js`](config.js) with your project URL and **public anon key**.
4. Enable your chosen auth providers in Supabase.
5. Set the **Site URL** and **Redirect URLs** to your deployment and development origins.

```js
window.GATEPASS = window.ENTRYGO = {
  supabaseUrl: "https://YOUR_PROJECT.supabase.co",
  supabaseAnonKey: "YOUR_PUBLIC_ANON_KEY",
  emailSignIn: false,
  googleSignIn: true
};
```

> 🔐 The anon key is designed for browser use (protected by RLS and grants). **Never** commit a service-role key, database password or OAuth client secret.

Google sign-in needs a configured OAuth provider and an authorised callback URL. Email magic links need the email provider and working email delivery. A local demo mode exists for experimentation only. **Do not use it for real events or real attendee data.**

### 3. Deploy

| Host | Setup |
| ---- | ----- |
| **GitHub Pages** | Settings → Pages → Deploy from branch → `main` / root |
| **Netlify** | Import repo, publish the root, no build command (`netlify.toml` included) |
| **Vercel** | Import as a static site, no build command (`vercel.json` included) |

Use **HTTPS** in production (camera access requires a secure context). If hosting under a subpath, add that subpath to Supabase redirect URLs. Check Supabase free-tier quotas, project pausing and auth email limits **before** event day.

## Database upgrades

> **Important:** existing installations must run [`migrations/20261210_manual_admission_fix.sql`](migrations/20261210_manual_admission_fix.sql) in the Supabase SQL Editor. Deploying the frontend alone **cannot** update PostgreSQL functions.

| Migration | Purpose |
| --------- | ------- |
| [`20261210_event_lifecycle.sql`](migrations/20261210_event_lifecycle.sql) | Adds end time, lifecycle mode, template and schedule constraints |
| [`20261210_manual_admission_fix.sql`](migrations/20261210_manual_admission_fix.sql) | Includes lifecycle changes, replaces gate RPCs, removes the obsolete five-argument `gp_admit` overload |

The latest migration is sufficient for both releases and is designed to be **re-runnable** and **non-destructive** to existing records. Still: back up first and test in a staging project.

**Apply and verify**

1. Supabase project → **SQL Editor → New query**.
2. Paste the full latest migration and run it.
3. If it fails on a custom dependency, inspect that dependency. **Do not** use `CASCADE` to force removal.
4. Refresh the site and test with a disposable event and pass.

## Using EntryGo

### Registration and pass issuance

Import a CSV/TSV, paste rows from Excel or Google Sheets, or add attendees one by one. Review the detected name, contact and tier columns before issuing.

```csv
name,email,tier
Example Attendee,attendee@example.com,Standard
Example Volunteer,volunteer@example.com,Volunteer
Example Speaker,speaker@example.com,VIP
```

- Phone numbers can be used instead of email. One contact column is stored.
- Duplicate name and contact combinations are filtered against the current roster.
- Built-in tiers: **Standard, VIP, Volunteer, Backstage**. Custom tier labels are supported.
- Email and WhatsApp actions **open prefilled messages in the external app**. EntryGo does **not** run an automated delivery service or verify delivery. Dispatch markers are local indicators only.

### Physical credentials (print specification)

| Item | Value |
| ---- | ----- |
| Paper | A4 portrait, 210 × 297 mm |
| Layout | 2 × 2, four passes per sheet |
| Badge size | 93 × 136 mm |
| Margin / gutter | 10 mm / 4 mm |
| QR area | 38 mm, black on white, four-module quiet zone |
| Styles | Signature colour design or ink-saving mode |
| Output | Browser print or Save as PDF |

Print at **100% scale**, disable headers/footers, and enable **background graphics** for the colour design. Contact details are omitted from badges. Long fields may be clipped to preserve the layout. **Test physical QR readability before a large print run.**

### Event lifecycle

| Status | Meaning | Admission |
| ------ | ------- | --------- |
| Draft | Configuration in progress | Blocked |
| Upcoming | Published, before scheduled start | Early admission allowed |
| Ongoing | Published, within schedule | Allowed |
| Completed | Scheduled end reached | Blocked |
| Archived | Retained for history | Blocked |

Published events with **no end date** stay "ongoing" after their start. Set an end date to close them automatically.

### Templates and duplication

| Template | Default duration | Purpose |
| -------- | ---------------- | ------- |
| Hackathon | 24 hours | Coding and innovation competitions |
| Conference | 8 hours | Summits, seminars, workshops |
| College fest | 48 hours | Campus cultural and technical events |
| Custom | Editable | Any format |

**Duplicate** reuses configuration as a new draft with a new event ID and gate code. Attendees, tokens and scan history are **not** copied. Multi-day events still allow **one admission per pass for the entire event**, not daily re-entry.

### Gate verdicts and operator actions

| Result | Operator action |
| ------ | --------------- |
| `ok`: Entry accepted | Admit the attendee; the pass is consumed |
| `dup`: Already admitted | Do **not** admit again; inspect the first admission |
| `wrong_event` | Check the attendee's event |
| `unknown` | Verify the credential or attendee record |
| `bad_code` | Obtain the current gate code |
| `event_closed` | Contact the organiser; admission is disabled |
| Network / RPC error | **No admission confirmed**; reconnect and verify status |

**Manual fallback:** tap **Find attendee**, search (2+ characters), pick the attendee, tap **Admit**, **check their ID**, then confirm within 15 seconds. No production admission is accepted offline.

## Operations

### Organiser checklist

- [ ] Create the event, confirm the schedule, and publish.
- [ ] Import a small sample roster and review generated credentials.
- [ ] Confirm the gate code and share it only with authorised staff.
- [ ] Test QR **and** manual admission on two devices, including a repeat attempt.
- [ ] Confirm the wallet locks after admission and dashboard counts agree.
- [ ] Verify camera permissions, mobile layout, connectivity and print output.
- [ ] Check database availability, quotas and your backup/recovery plan.
- [ ] Rotate the gate code if exposed; archive the event afterwards.

### Gate staff playbook

Use Chrome or Safari over HTTPS. Join with the current gate code, choose a meaningful gate name, and start the camera. If a screen is damaged or the camera is unavailable, use photo decoding or ID-checked name lookup. **Never treat an offline cache, a screenshot, or a local-demo verdict as proof of real admission.**

## Troubleshooting

| Symptom | Resolution |
| ------- | ---------- |
| Manual admission: *function is not unique* | Apply the latest manual-admission SQL migration, then refresh |
| Event form reports missing schedule fields | Apply the latest migration; verify the three new columns exist |
| Gate code mismatch | Confirm the event and get the current code |
| Camera unavailable | Use HTTPS, grant permission, try a supported browser, or use photo/name fallback |
| Pass shows cached status | Reconnect and refresh; staff must verify online |
| QR still visible after admission | Wait for the next refresh (≈5 s) or reopen; the server record is authoritative |
| Sign-in redirects incorrectly | Check Supabase Site URL, Redirect URLs and OAuth provider settings |
| New design not visible | Hard-refresh; check the deployed commit and clear the service worker cache |
| Print layout differs | A4 portrait, 100% scale, no headers/footers; test before bulk printing |

---

# Level 3: Master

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
        A["Auth: Google / email"]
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

**Design stance:** no application server. All trust-critical logic (validation, lifecycle checks, the one-admission lock) lives in **PostgreSQL**, not in the client. The frontend is a presentation and ergonomics layer that cannot be trusted to enforce admission.

### Application routes

| Route | Access | Purpose |
| ----- | ------ | ------- |
| `/` | Public / organiser | Landing and authenticated workspace |
| `/#/new` | Organiser | Create event |
| `/#/profile` | Organiser | Account centre |
| `/#/e/{event-id}` | Event owner | Command centre |
| `/#/e/{event-id}/edit` | Event owner | Edit event |
| `/#/e/{event-id}/duplicate` | Event owner | Copy configuration |
| `/#/e/{event-id}/passes` | Event owner | Attendee directory |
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

Principal fields only. See [`schema.sql`](schema.sql) for full definitions, defaults, grants and constraints.

**Lifecycle storage:** the DB stores only `draft`, `published` or `archived` in `lifecycle_mode`. *Upcoming*, *ongoing* and *completed* are **derived** from `starts_at` / `ends_at` at read time.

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

## The admission engine

### QR and manual entry share one lock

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
    Note over W: Used pass hides its QR
```

**Invariant:** at most **one accepted scan per pass**.

- Both `gp_scan` (QR) and `gp_gate_admit` (manual) call the same internal six-argument `gp_admit` helper.
- The **partial unique index** `gp_scans_first_once` enforces the invariant at the storage layer.
- The insert uses `ON CONFLICT (pass_id) WHERE is_first DO NOTHING`, so concurrent requests cannot both record a first admission **while that index is intact**.
- Repeats return the **original** admission time and gate.
- The wallet hides the QR after the next successful status refresh (normally ~5 s while visible). A screenshot or printed QR stays readable but **cannot** obtain another accepted admission.

### RPC reference

| RPC | Responsibility |
| --- | -------------- |
| `gp_pass(p_token)` | Read one token-authorised pass and its admission status |
| `gp_gate_join(p_code)` | Resolve event and initial counts via gate code |
| `gp_scan(p_code, p_token, p_gate, p_device)` | Validate a QR and request admission |
| `gp_gate_find(p_code, p_query)` | Search attendee names with masked contact hints |
| `gp_gate_admit(p_code, p_pass, p_gate, p_device)` | Manual admission for a selected pass |
| `gp_gate_stats(p_code)` | Gate counts and recent activity |
| `gp_rotate_code(p_event)` | Rotate the owner's gate code |
| `gp_admit(p_event, p_pass, p_name, p_gate, p_device, p_tier)` | **Internal** atomic admission helper (not a public client RPC) |
| `gp_counts(p_event)` | **Internal** event counts helper |

### Why the migration exists (the "not unique" bug)

An obsolete five-argument `gp_admit` overload coexisted with the six-argument version, causing:

```
function public.gp_admit(uuid, uuid, text, text, text) is not unique
```

The manual-admission repair migration fixes this by (1) calling the helper with explicit six-argument signatures, (2) dropping the obsolete overload with `RESTRICT` (never `CASCADE`), and (3) revoking direct client access to the internal helper. No extra QR-lock column is needed.

### Read-only verification queries

These inspect state; they never admit anyone or modify data.

```sql
-- Expect the six-argument helper only, not the obsolete five-argument overload.
select oid::regprocedure as signature
from pg_proc
where pronamespace = 'public'::regnamespace
  and proname = 'gp_admit';

-- Confirm the partial unique first-admission index exists.
select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename  = 'gp_scans'
  and indexname  = 'gp_scans_first_once';

-- Expect ZERO rows: no pass may have multiple accepted admissions.
select pass_id, count(*) as accepted_count
from public.gp_scans
where is_first
group by pass_id
having count(*) > 1;
```

## Security and privacy model

Security rests on **database constraints, event ownership, private tokens and gate-code-authorised RPCs**, not on frontend controls.

| Control | Detail |
| ------- | ------ |
| **Random credentials** | Pass tokens: 24 random bytes (**192 bits**). Gate codes: separate 8-character secrets. Treat both as secrets. |
| **Owner isolation** | RLS restricts organisers to their own events. Public gate functions check the gate code; attendee lookup is token-authorised. |
| **Single-entry integrity** | Partial unique index enforces ≤ 1 accepted scan per pass. Manual and QR admission share one helper. |
| **Lifecycle enforcement** | Draft, archived and completed events cannot admit through the updated server functions. |
| **Public config** | The anon key is meant for browsers (with RLS and grants). Never expose service-role keys, DB passwords or OAuth secrets. |
| **Data handling** | Events: owner + schedule. Passes: name, one contact, tier, token. Scans: time, gate, device, first/repeat. Deleting an event **cascades** to its passes and scans. |
| **Privacy boundary** | `gp_pass` currently returns the selected contact field (the wallet neither displays nor retains it in its normalised cache). Don't share pass links publicly. Gate name search **masks** contact hints. |
| **Local state** | Branding, dispatch markers, demo records and cached wallet details may live in the browser. Clear shared devices after use. Offline cache is **not** authoritative. |

### Known limitations (be honest about these)

- Gate staff share **one event credential**. There are no per-staff accounts yet.
- Tier labels **do not** independently enforce access zones.
- Legacy QR-activation fields are **not enforced** by the admission RPC.
- Authorised owners can delete admission records under current policies, so the lock is **not an immutable audit ledger**.
- Review access policies, token exposure, rate limiting, retention and recovery before any high-risk deployment.

**Reporting vulnerabilities:** contact the maintainer **privately**. Never post live tokens, gate codes or attendee data in a public issue.

## Offline and PWA behaviour

- `manifest.json` makes the app installable where supported.
- `sw.js` uses a **network-first** strategy for assets with an offline display fallback.
- Offline mode is for **display only**. Production admission **always** requires a live server verdict.
- If the UI looks stale after a deploy, hard-refresh or clear the service worker cache.

## Repository guide

```
EntryGo/
├── index.html                  # Landing + organiser workspace
├── gate/index.html             # Gate Terminal
├── p/index.html                # Digital attendee wallet
├── admin/                      # Admin area
├── config.js                   # Public Supabase configuration
├── schema.sql                  # Complete database setup
├── migrations/
│   ├── 20261210_event_lifecycle.sql
│   └── 20261210_manual_admission_fix.sql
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
├── docs/                       # Additional documentation
├── tests/                      # Tests
├── vendor/                     # Vendored dependencies and licences
├── manifest.json               # PWA metadata
├── sw.js                       # Service worker / asset caching
├── netlify.toml  vercel.json   # Static-host configuration
├── DEPLOYMENT.md  DESIGN.md  CHANGELOG.md
├── UI-UX-UPDATE-REPORT.md      # Implementation and release history
├── LICENSE
└── README.md
```

## Validation status

**Covered by source-level checks and local simulation:** lifecycle boundaries, event duplication, daily admission counts, manual-to-QR and QR-to-manual rejection, invalid event/code handling, and four-up print grouping. See the [release report](UI-UX-UPDATE-REPORT.md) for individual checks.

**Not yet verified:** production Supabase migration execution, authenticated end-to-end tests, cross-device concurrency tests, browser compatibility matrix, physical QR scanning and PDF pagination.

**Not claimed:** no independent security audit, no load-test benchmark, no uptime guarantee.

## Roadmap

*Proposed enhancements, not current features.*

| Area | Potential enhancement |
| ---- | --------------------- |
| Event operations | Per-day or session-specific admission policies |
| Staff management | Individual staff accounts, role permissions, revocable credentials |
| Security | Rate limits, immutable audit events, privacy-minimised RPC responses |
| Attendee experience | Calendar integration, optional wallet integrations |
| Analytics | Event comparisons, advanced reports, verified export workflows |
| Quality | Automated browser, database-concurrency and accessibility regression tests |

---

## 🤝 Contributing

1. Fork the repository.
2. Reproduce the issue using **synthetic data** only.
3. Make a focused change.
4. Open a pull request describing the behaviour change, how you verified it, and any **SQL migration** requirements.

Ground rules: preserve the shared admission invariant and the RLS boundaries. Never include production credentials, attendee lists or private pass links.

For history, read the [UI/UX update report](UI-UX-UPDATE-REPORT.md). For bugs and ideas, use [GitHub Issues](https://github.com/shahdhairyah/EntryGo/issues).

## 📄 License and credits

EntryGo is released under the [MIT License](LICENSE). Third-party libraries and fonts keep their own licenses; see [`vendor/LICENSES.md`](vendor/LICENSES.md).

---

<div align="center">

<img src="assets/img/logo.png" alt="EntryGo" width="48" />

### Build the event. Own the experience.

[entrygo.live](https://entrygo.live/) · [Shah Dhairya](https://www.shahdhairyah.in/) · [GitHub](https://github.com/shahdhairyah/EntryGo)

EntryGo · Open-source event entry management · 2026

</div>
