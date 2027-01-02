import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const gate = readFileSync(new URL("../gate/index.html", import.meta.url), "utf8");
const wallet = readFileSync(new URL("../p/index.html", import.meta.url), "utf8");
const registration = readFileSync(new URL("../register/index.html", import.meta.url), "utf8");
const gateCss = readFileSync(new URL("../assets/css/gate-terminal.css", import.meta.url), "utf8");
const css = readFileSync(new URL("../assets/css/entrygo-command-centre.css", import.meta.url), "utf8");
const walletCommandCss = readFileSync(new URL("../assets/css/entrygo-wallet-command.css", import.meta.url), "utf8");
const passJs = readFileSync(new URL("../assets/js/pass.js", import.meta.url), "utf8");
const registrationJs = readFileSync(new URL("../assets/js/registration-public.js", import.meta.url), "utf8");
const registrationCommandCss = readFileSync(new URL("../assets/css/entrygo-registration-command.css", import.meta.url), "utf8");
const gateJs = readFileSync(new URL("../assets/js/gate.js", import.meta.url), "utf8");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

test("Organiser profile shell shares the EntryGo command-centre identity", () => {
  assert.ok(index.includes("ENTRYGO"));
  assert.ok(index.includes("EVENT COMMAND CENTRE"));
  assert.ok(index.includes("assets/css/entrygo-command-centre.css"));
  assert.ok(index.includes("eg-shell-header"));
  assert.ok(index.includes("eg-shell-footer"));
});

test("Gate terminal has consistent navigation, cross-links, footer and dedicated styling", () => {
  assert.ok(gate.includes("ENTRYGO"));
  assert.ok(gate.includes("EVENT COMMAND CENTRE"));
  assert.ok(gate.includes("../p/"));
  assert.ok(gate.includes("gt-footer-brand"));
  assert.ok(gate.includes("assets/css/entrygo-command-centre.css"));
  assert.ok(css.includes(".gate-terminal .gt-footer"));
  for (const marker of ["joinForm", "gtCameraToggle", "leaveBtn", "egAdmissionCount", "gtRetry"]) {
    assert.ok(gate.includes(marker), "Gate scanner control missing: " + marker);
  }
  for (const marker of ["joinForm", "gp_gate_join", "gp_scan", "gp_gate_stats"]) {
    assert.ok(gateJs.includes(marker), "Gate scanner logic missing: " + marker);
  }
  assert.ok(gateCss.includes(".gt-workspace"));
});

test("Digital pass portal shares identity while preserving wallet actions and print flow", () => {
  assert.ok(wallet.includes("ENTRYGO"));
  assert.ok(wallet.includes("EVENT COMMAND CENTRE"));
  assert.ok(wallet.includes("assets/css/entrygo-command-centre.css"));
  assert.ok(wallet.includes("assets/css/entrygo-wallet-command.css"));
  assert.ok(wallet.includes("eg-shell-header"));
  assert.ok(wallet.includes("eg-shell-footer"));
  for (const marker of ["walletPrintDialog", "walletPrintConfirm", "walletStatus", "walletMain"]) {
    assert.ok(wallet.includes(marker), "Wallet shell feature missing: " + marker);
  }
  for (const marker of ["gp_pass", "validToken", "openPrintPreview", "wallet-print-sheet", "window.print()"]) {
    assert.ok(passJs.includes(marker), "Wallet pass logic missing: " + marker);
  }
  assert.ok(css.includes(".eg-wallet .wallet-ticket"));
});

test("Wallet route uses the premium attendee experience without changing pass controls", () => {
  for (const marker of ["walletCopy", "walletShare", "walletPrint", "walletRefresh", "walletExpand", "walletQrDialog", "walletPrintDialog"]) {
    assert.ok(passJs.includes(marker) || (marker === "walletPrintDialog" && wallet.includes(marker)), "Missing attendee pass action: " + marker);
  }
  for (const selector of [".eg-wallet .wallet-intro", ".eg-wallet .wallet-ticket", ".eg-wallet .wallet-qr-frame", ".eg-wallet .wallet-panel", "@media screen and (max-width:560px)", "@media(prefers-reduced-motion:reduce)"]) {
    assert.ok(walletCommandCss.includes(selector), "Missing wallet design: " + selector);
  }
  assert.ok(walletCommandCss.includes("@media screen"), "Wallet overrides must remain screen-only and preserve print output");
  assert.ok(sw.includes("./assets/css/entrygo-wallet-command.css"));
});

test("Public registration portal uses the premium application experience", () => {
  assert.ok(registration.includes("ENTRYGO / REGISTRATION"));
  assert.ok(registration.includes("assets/css/registration-portal.css"));
  assert.ok(registration.includes("assets/css/entrygo-registration-command.css"));
  for (const marker of ["gp_reg_form", "gp_reg_submit_typed", "gp_reg_status", "approval_mode", "automaticApproval", "paymentRequest", "rpProgress", "rgForm", "rgCopyReceipt"]) {
    assert.ok(registrationJs.includes(marker), "Registration workflow missing: " + marker);
  }
  for (const selector of [".rp-event", ".rp-form-card", ".rp-progress", ".rp-status-main", ".rp-receipt", ".rp-state-approved", "@media screen and (max-width:600px)", "@media(prefers-reduced-motion:reduce)"]) {
    assert.ok(registrationCommandCss.includes(selector), "Missing registration portal design: " + selector);
  }
  assert.ok(sw.includes("./assets/css/entrygo-registration-command.css"));
});

test("Public registration exposes Visitor pass types only", () => {
  assert.ok(registration.includes("registration-public.js?v=visitor-only-20270101"));
  assert.ok(registrationJs.includes("function isVisitorPassType"));
  assert.ok(registrationJs.includes("filter(isVisitorPassType)"));
  assert.ok(registrationJs.includes("Visitor pass"));
  assert.ok(registrationJs.includes("No active Visitor pass is currently available"));
  assert.ok(sw.includes("./assets/js/registration-public.js?v=visitor-only-20270101"));
});

test("Command-centre stylesheet is available offline with a fresh cache generation", () => {
  assert.ok(sw.includes("./assets/css/entrygo-command-centre.css"));
  assert.match(sw, /entrygo-pwa-security-scanner-71/);
});
