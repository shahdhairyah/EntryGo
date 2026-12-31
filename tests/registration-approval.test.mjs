import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (name) => fs.readFileSync(path.join(ROOT, name), "utf8");

test("Registration approval migration defaults to manual and restricts modes", () => {
  const sql = read("migrations/20261231_registration_approval_mode.sql");
  assert.match(sql, /approval_mode text not null default 'manual'/i);
  assert.match(sql, /approval_mode in \('manual', 'automatic'\)/i);
  assert.match(sql, /gp_reg_approval_mode_set/i);
  assert.match(sql, /gp_team_permission\(p_event,\s*'registrations'\)/i);
  assert.match(sql, /revision is distinct from p_revision/i);
});

test("Automatic registration approval is transactional, capacity-aware and payment-safe", () => {
  const sql = read("migrations/20261231_registration_approval_mode.sql");
  assert.match(sql, /form\.approval_mode='automatic'/i);
  assert.match(sql, /status='approved',pass_id=new_pass/i);
  assert.match(sql, /if reg\.fee_paise=0 then/i);
  assert.match(sql, /payment_status='pending'/i);
  assert.match(sql, /gp_passes/i);
  assert.match(sql, /gp_pass_types/i);
  assert.match(sql, /max_attendees/i);
  assert.match(sql, /v_receipt_hash/i);
  assert.match(sql, /revoke all on function public\.gp_reg_submit\(/i);
});

test("Registration studio exposes a saved manual/automatic approval selector", () => {
  const src = read("assets/js/registration-admin.js");
  assert.match(src, /id="rgApprovalMode"/);
  assert.match(src, /value="manual"/);
  assert.match(src, /value="automatic"/);
  assert.match(src, /gp_reg_approval_mode_set/);
  assert.match(src, /p_mode:mode/);
  assert.match(src, /p_revision:revision/);
});

test("Public registration discloses automatic approval and payment behavior", () => {
  const src = read("assets/js/registration-public.js");
  assert.match(src, /approvalMode=data\.approval_mode==="automatic"/);
  assert.match(src, /approved automatically/i);
  assert.match(src, /verified payment/i);
});

test("Free and paid registration both work with manual and automatic approval", () => {
  const approval = read("migrations/20261231_registration_approval_mode.sql");
  const payments = read("migrations/20261216_cashfree_payment_ready.sql");
  const admin = read("assets/js/registration-admin.js");
  const publicPortal = read("assets/js/registration-public.js");

  // Pricing is independent from the approval-mode selector.
  assert.match(admin, /id="rgPayType"/);
  assert.match(admin, /value="free"/);
  assert.match(admin, /value="paid"/);
  assert.match(admin, /id="rgApprovalMode"/);
  assert.match(admin, /value="manual"/);
  assert.match(admin, /value="automatic"/);

  // Free + Automatic: immediate approval creates the selected digital pass.
  assert.match(approval, /form\.approval_mode\s*=\s*'automatic'/i);
  assert.match(approval, /if reg\.fee_paise=0 then[\s\S]*?insert into public\.gp_passes/i);

  // Paid + Automatic: auto-approve/reserve, but do not issue a pass before payment.
  assert.match(approval, /set status\s*=\s*'approved',[\s\S]*?pass_id\s*=\s*new_pass/i);
  assert.match(approval, /if reg\.fee_paise=0 then/i);

  // Free + Manual: manual review approves and issues the pass.
  assert.match(payments, /if r\.fee_paise=0 then[\s\S]*?insert into public\.gp_passes/i);

  // Paid + Manual and Paid + Automatic share the same verified-payment gate.
  assert.match(payments, /r\.status<>'approved' or r\.fee_paise<=0/i);
  assert.match(payments, /insert into public\.gp_passes/i);
  assert.match(publicPortal, /payment required to unlock your pass/i);
  assert.match(publicPortal, /verified payment/i);
});
