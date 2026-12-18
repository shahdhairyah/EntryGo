import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { INVITABLE_ROLES, ROLE_LABELS, canInviteAs, hasEventPermission } from "../assets/js/event-roles.js";

test("only owner and protected admin have full event access", () => {
  for (const role of ["owner", "admin"]) {
    for (const permission of ["read", "team", "administer", "gate", "registrations", "programme", "passes", "settings"]) {
      assert.ok(hasEventPermission(role, permission), role + " needs " + permission);
    }
  }
  for (const role of [...Object.keys(INVITABLE_ROLES), "unknown", "toString", null]) {
    assert.equal(hasEventPermission(role, "administer"), false);
  }
  assert.equal(hasEventPermission("co-organiser", "team"), true);
  assert.equal(hasEventPermission("viewer", "team"), false);
  assert.equal(ROLE_LABELS.admin, "Admin");
});

test("invites and role changes offer only the five staff roles", () => {
  assert.deepEqual(Object.keys(INVITABLE_ROLES),
    ["co-organiser", "registration-manager", "programme-manager", "gate-operator", "viewer"]);
  for (const role of ["admin", "owner", "Admin", "__proto__", "constructor", null]) {
    assert.equal(canInviteAs(role), false);
  }
});

test("new installations include the protected admin migration", () => {
  const migration = readFileSync(new URL("../migrations/20261218135301_protected_event_admin.sql", import.meta.url), "utf8");
  const schema = readFileSync(new URL("../schema.sql", import.meta.url), "utf8");
  assert.ok(schema.includes(migration));
});
