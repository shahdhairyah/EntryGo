import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const edge = readFileSync(new URL("../supabase/functions/entrygo-email/index.ts", import.meta.url), "utf8");
const team = readFileSync(new URL("../assets/js/team-studio.js", import.meta.url), "utf8");
const migration = readFileSync(new URL("../migrations/20270101173200_team_invite_email_delivery.sql", import.meta.url), "utf8");
const statusMigration = readFileSync(new URL("../migrations/20270101173600_team_invite_email_status.sql", import.meta.url), "utf8");

test("All EntryGo transactional messages use the distinctive Command Centre email shell", () => {
  assert.ok(edge.includes("EVENT COMMAND CENTRE"));
  assert.ok(edge.includes("THE MOMENT, MANAGED."));
  assert.ok(edge.includes("DIGITAL PASS SYSTEM POWERED BY"));
  assert.ok(edge.includes("EVENT TECHNOLOGY MANAGED BY"));
  for (const template of ["manualPassMessage", "messageFor", "teamInviteMessage"]) {
    assert.ok(edge.includes(template), "Missing email template: " + template);
  }
});

test("Team invitations are sent through an authenticated, deduplicated delivery flow", () => {
  for (const marker of ["action===\"team_invite\"", "sendTeamInvite(", "gp_team_invite_email_claim", "gp_team_invite_email_finish", "getUser(token)", "isAllowedRequestOrigin(requestOrigin)"]) {
    assert.ok(edge.includes(marker), "Missing protected invitation mail step: " + marker);
  }
  assert.ok(team.includes('sb.functions.invoke("entrygo-email"'));
  assert.ok(team.includes("data-resend-invite"));
  assert.ok(team.includes("email_state"));
});

test("Invite delivery tracking is private and retries can be audited", () => {
  assert.ok(migration.includes("enable row level security"));
  assert.ok(migration.includes("revoke all on public.gp_event_invite_mail"));
  assert.ok(migration.includes("60 seconds"));
  assert.ok(statusMigration.includes("'email_sent_at'"));
  assert.ok(statusMigration.includes("'email_error'"));
});
