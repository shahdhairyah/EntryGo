import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const reg = readFileSync(new URL("../assets/js/registration-admin.js", import.meta.url), "utf8");
const regCss = readFileSync(new URL("../assets/css/registration.css", import.meta.url), "utf8");
const team = readFileSync(new URL("../assets/js/team-studio.js", import.meta.url), "utf8");
const teamCss = readFileSync(new URL("../assets/css/team-studio.css", import.meta.url), "utf8");
const teamCommandCss = readFileSync(new URL("../assets/css/entrygo-team-command.css", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

test("Registration Studio keeps approval, pricing, application and form controls", () => {
  for (const feature of ["gp_reg_configure", "gp_reg_approval_mode_set", "gp_reg_fee_set", "gp_reg_payment_summary", "rgOverview", "rgMetrics", "rgPaymentMetrics", "rgAdd", "rgSave"]) assert.ok(reg.includes(feature), "Missing registration workflow: " + feature);
  assert.ok(reg.includes("Manual approval") && reg.includes("Automatic approval"));
  assert.ok(reg.includes("Free registration") && reg.includes("Paid registration"));
  for (const selector of [".rg-hero", ".rg-overview", ".rg-overview-card", ".rg-metrics", "@media(max-width:560px)"]) assert.ok(regCss.includes(selector), "Missing registration UI styling: " + selector);
});
test("Team Studio adds search and collaboration overview without weakening protected roles", () => {
  for (const feature of ["tmOverview", "tmSearch", "visibleMembers", "visibleInvites", "gp_team_invite", "gp_team_set_role", "gp_team_remove", "gp_team_cancel_invite", "m.is_admin", "tm-admin", "tm-command-v3", "sb.functions.invoke(\"entrygo-email\"", "data-resend-invite", "Team invitation created · email sent"]) assert.ok(team.includes(feature), "Missing team workflow or protection: " + feature);
  assert.ok(team.includes('hasEventPermission(data?.role,"administer")'));
  assert.ok(team.includes("canInviteAs(m.role)"));
  for (const selector of [".tm-hero", ".tm-overview", ".tm-overview-card", ".tm-toolbar", ".tm-role-guide", "@media(max-width:560px)"]) assert.ok(teamCss.includes(selector), "Missing team UI styling: " + selector);
  assert.ok(index.includes("assets/css/entrygo-team-command.css?v=20270101"));
  assert.ok(teamCommandCss.includes(".tm-command-v3 .tm-invite"));
  assert.ok(teamCommandCss.includes(".tm-command-v3 .tm-mail-status[data-state=sent]"));
  assert.ok(teamCommandCss.includes(".tm-command-v3 .tm-mail-status[data-state=failed]"));
  assert.ok(sw.includes("./assets/css/entrygo-team-command.css"));
  assert.ok(sw.includes("entrygo-pwa-security-scanner-64"));
});
