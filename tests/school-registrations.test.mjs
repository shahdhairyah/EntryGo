import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const organiser = read("assets/js/organiser.js");
const moduleSource = read("assets/js/school-registrations.js");
const baseMigration = read("migrations/20270102100000_school_group_registration.sql");
const migration = read("migrations/20270102153000_school_group_admission_without_roster.sql");
const countFix = read("migrations/20270102153100_school_group_admission_counts_capacity_fix.sql");
const jsonbFix = read("migrations/20270102120000_fix_school_group_list_jsonb_coalesce.sql");
const gate = read("assets/js/gate.js");
const index = read("index.html");
const sw = read("sw.js");

test("school workspace uses existing event registration permissions", () => {
  assert.match(organiser, /schoolRegistrationsView/);
  assert.match(organiser, /"\/schools":"registrations"/);
  assert.match(moduleSource, /gp_school_group_create/);
});

test("school registration collects group size without a student roster", () => {
  assert.match(moduleSource, /Group size \/ total entries/);
  assert.match(moduleSource, /entry_capacity/);
  assert.match(moduleSource, /min="1" max="2000" step="1"/);
  assert.match(moduleSource, /p_students:\s*\[\]/);
  assert.doesNotMatch(moduleSource, /sgStudents|sgCsv|studentRow|Student roster|Import CSV|gp_school_student_add|exportCsv|data-student/);
});

test("a single group QR admits the remaining group entries idempotently", () => {
  assert.match(migration, /gp_school_group_scans/);
  assert.match(migration, /unique\(group_id\)/);
  assert.match(migration, /gp_school_gate_admit_group/);
  assert.match(migration, /remaining/);
  assert.match(gate, /data-school-group-admit/);
  assert.match(gate, /gp_school_gate_admit_group/);
  assert.match(gate, /SCHOOL GROUP ALREADY ADMITTED/);
  assert.doesNotMatch(gate, /data-school-admit|gp_school_gate_admit\(/);
});

test("historical student records remain intact but new roster writes are disabled", () => {
  assert.match(baseMigration, /public\.gp_school_students/);
  assert.match(migration, /revoke all on function public\.gp_school_student_add/);
  assert.match(migration, /revoke all on function public\.gp_school_gate_admit\(/);
  assert.doesNotMatch(migration, /drop table public\.gp_school_students|delete from public\.gp_school_students/i);
  assert.match(migration, /alter table public\.gp_school_group_scans enable row level security/);
});

test("approval and event capacity are calculated from declared group size", () => {
  assert.match(baseMigration, /entry_capacity between 1 and 2000/);
  assert.match(migration, /sum\(entry_capacity\)/);
  assert.match(countFix, /sum\(g\.entry_capacity\)/);
  assert.match(moduleSource, /Automatic approval/);
  assert.match(moduleSource, /gp_school_settings_set/);
});

test("school registration list retains the JSONB coalesce fix", () => {
  assert.match(jsonbFix, /jsonb_agg/);
  assert.match(jsonbFix, /'\[\]'::jsonb/);
  assert.doesNotMatch(jsonbFix, /'\[\]'::json\)/);
});

test("school assets are loaded and cached by the app shell", () => {
  assert.match(index, /school-registrations\.css/);
  assert.match(sw, /school-registrations\.js/);
  assert.match(sw, /school-registrations\.css/);
});
