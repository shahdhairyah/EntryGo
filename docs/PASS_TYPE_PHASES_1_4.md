# EntryGo — Pass Type Integration (Phases 1–4)

## Scope
- **Registration:** Public registration presents active and available event-specific pass types. Server-side `gp_reg_submit_typed` validates selection; review and payment issuance preserve it. Legacy `gp_reg_submit` remains for older clients and defaults to Standard.
- **Admission:** `gp_admit` enforces `gp_pass_types.gate_allowed` for all normal and manual event check-ins. Session checkpoint scan `gp_session_scan` requires prior event check-in and an allowed category.
- **Sessions:** Organisers select allowed types in the session editor. Empty selection means all event pass types. Session visits are recorded separately to preserve the single event gate admission.
- **Badges:** Existing Badge Studio Pro A4 formats 1/2/4/6/8 and QR preflight remain, with pass-specific colours added.
- **Analytics and operations:** Pass-type studio shows issued/check-in/application/payment-reservation metrics and low/full capacity warnings. Event duplication clones the type catalog, not attendee credentials.

## Deployment order
Apply SQL files in this order (these are already applied to EntryGo Supabase project `pzdjojumxynhlwrwgkbp`):
1. `20261220_pass_types_phases_1_4.sql`
2. `20261220_pass_types_gate_discovery_and_clone.sql`
3. `20261220_pass_types_session_editor_and_capacity.sql`
4. `20261220_pass_types_security_grants.sql`
5. `20261220_pass_type_capacity_reservations_fix.sql`
6. `20261220_pass_type_lock_order.sql`

Migration `20261220_event_pass_types.sql` from the prior release is prerequisite.

## Production acceptance checklist
- Register for two pass types, ensure each appears in review, and verify that free and paid approvals issue the selected type.
- Check expired/unpublished events, full types, disabled types, and duplicate receipts.
- Test concurrent checkouts, approvals, and bulk manual pass issuance at capacity.
- Scan an allowed and a denied type at the event gate using both QR and manual lookup.
- Check sessions: eligible type, ineligible type, no prior event admission, duplicate session scan, different-event QR.
- Verify owner, admin, registration manager, programme manager, gate operator and viewer permissions.
- Print a real A4 sample for all five badge formats, including long custom names, and verify QR scanability.
- Duplicate an event, confirm catalog settings copied but passes, scans, and registrations not copied.
- Test mobile Safari/Chrome, real accounts, live deployment, and screen reader interactions.

## Limits
- Production browser and printed QR device testing have not yet been completed.
- Access is event-wide at main entry and per session at session checkpoints; room-specific physical gates need a separate checkpoint design.
- Capacity warnings are calculated when the pass type studio is loaded/refreshed; these are not out-of-band email or WhatsApp notifications.
- Badge theme settings remain local to the browser/event, while pass category colours are stored in Supabase.
