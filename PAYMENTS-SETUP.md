# EntryGo payment-ready registration

This change adds owner-defined INR public-registration fees, separate payment/approval states, payment verification and organiser-only payment totals. CSV imports and manual additions still issue free passes. Digital passes, printed badges, QR content and gate screens are unchanged.

## Deployment order (do not merge/deploy frontend before the migration)

1. Back up production; use a separate Supabase staging project first. Apply all existing migrations through `20261215_event_creation_rls_fix.sql`, then `migrations/20261216_cashfree_payment_ready.sql`. A fresh project can use the updated `schema.sql`.
2. Deploy the Edge Function from the feature branch (replace PROJECT_REF with your project ref):
   ```sh
   supabase functions deploy entrygo-payment --project-ref PROJECT_REF --no-verify-jwt
   ```
   The public application receipt is checked inside the function; webhook requests are authenticated by Cashfree HMAC and independently verified with Cashfree's API. Do not deploy this as a client-trusted payment confirmation endpoint.
3. In Supabase Dashboard → Edge Functions → Secrets, configure the following. Never put secret values in GitHub, browser JS, config.js, screenshots, or chat. Supabase supplies SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to the Edge Function.
   
   | Secret | Value |
   | --- | --- |
   | ENTRYGO_PAYMENTS_ENABLED | false until activation and staging tests pass |
   | ENTRYGO_PAYMENT_ORIGIN | https://entrygo.live (or exact staging origin, no trailing slash) |
   | CASHFREE_MODE | sandbox on isolated staging; production for live |
   | CASHFREE_APP_ID | Cashfree PG app ID |
   | CASHFREE_SECRET_KEY | Cashfree PG secret |
   | ENTRYGO_ALLOW_SANDBOX | true only in isolated staging, never in production |
   
   No credentials are required to deploy the disabled adapter. Missing credentials cause HTTP 503, not a fake success or a generated pass.
4. In Cashfree dashboard configure the successful-payment webhook at `https://PROJECT_REF.supabase.co/functions/v1/entrygo-payment`, with a supported PG webhook version. Allowlist the actual frontend origin as required by Cashfree and complete merchant activation.
5. Deploy the updated frontend only after the database migration. Free events remain free by default. Existing applications and passes are retained. The owner saves a registration form, then saves pricing under Public registration → Registration pricing. Pricing changes invalidate stale form revisions and apply only to future submissions.
6. Test on staging; only enable new checkout after verification succeeds. For a production pause, set ENTRYGO_PAYMENTS_ENABLED=false while retaining the existing gateway secrets so previously charged payments can still reconcile. Never switch an existing payments database between sandbox and production modes.

## Behavior and design decisions

- INR stored as integer paise. The initial accepted amount range is ₹1–₹100,000, or ₹0 for free. Owners and protected event admins can change pricing. Registration managers may review applications.
- Public registration displays the fee before submission. The fee snapshot is immutable for that application. Approved paid registrations reserve a seat, while free approvals issue a Standard QR pass immediately.
- Payment is attempted on the private status page with a valid Indian mobile number. Gateway order ID is deterministic per registration and creation uses the registration UUID as an idempotency key. Existing active orders are reused; a failed or cancelled payment does not issue a pass.
- One server-side transaction consumes a reserved seat and creates a single pass only for a verified Cashfree successful INR payment matching the snapshot. Receipt links, not client-supplied amounts or success flags, authorize the application status.
- Existing capacity is enforced for CSV/manual issuance and approved unpaid reservations. Paid pass deletion and event deletion with approved paid registrations are blocked; archive instead.
- Gross collected and outstanding are shown to authorised registration staff; no payment information is printed or exposed in pass/gate UI.
- All collected money initially goes to the configured EntryGo merchant account. Easy Split vendor settlement, commissions, refunds, chargeback handling, automatic expired-order replacement, reservation cancellation/release, and reconciliation of exceptional orders are **not implemented**. Expired/inactive orders stop checkout rather than creating another potential charge. Approved unpaid reservations remain until verified; do not enable real paid registration until cancellation/refund/settlement policies and reconciliation are ready.
- Cashfree convenience charges/international currencies are not supported by the matching rules. Use INR without payer surcharges for this implementation.
- Add rate limiting and operational reconciliation monitoring before public production rollout. The receipt secret is high entropy, and new gateway orders are restricted to approved paid applications.

## Staging acceptance checklist

- [ ] Existing migrated and fresh schema install without SQL errors; verify RLS and RPC grants.
- [ ] Create owner A / owner B events at different amounts, verify cross-event role restrictions.
- [ ] Free registration: submit, approve, exactly one QR pass.
- [ ] CSV and manual issue: no Cashfree order; pass and badge design unchanged.
- [ ] Paid registration: fee shown, pending application cannot pay, approval reserves capacity and returns no pass.
- [ ] Change fee after submission: existing fee remains locked; old forms must reload.
- [ ] Try manipulating request amount or payment flag: server uses stored fee and verified gateway details.
- [ ] Gateway disabled/missing credentials: checkout returns unavailable and no pass.
- [ ] Sandbox success: one pass created; repeat verification and duplicate webhook produce no second pass.
- [ ] Sandbox failed/cancelled transaction: no pass; active order may be reused.
- [ ] Invalid webhook signature, wrong amount, wrong currency and incorrect receipt: no pass.
- [ ] Concurrent approval/CSV/payment at the capacity boundary: no overselling.
- [ ] Payment totals update only after confirmed success; unauthorised user cannot read them.
- [ ] Verify actual Cashfree settlement, refunds and reconciliation before enabling live paid events.

API references: https://www.cashfree.com/docs/api-reference/payments/latest/orders/create-order ; https://www.cashfree.com/docs/api-reference/payments/latest/payments/get-payments-for-an-order ; https://www.cashfree.com/devstudio/preview/pg/web/popupCheckout ; https://www.cashfree.com/devstudio/preview/pg/tools/webhookVerification ; https://supabase.com/docs/guides/functions/secrets .
