import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sessionState, sessionMinutes, sessionDuration, filterSessions } from "../assets/js/sessions-studio.js";

const dateKey = date => date.toISOString().slice(0, 10);
const row = (id, title, starts_at, ends_at, extra = {}) => ({ id, title, starts_at, ends_at, ...extra });

test("Session lifecycle status has exact start and end boundaries", () => {
  const session = row("a", "Opening", "2027-01-01T10:00:00.000Z", "2027-01-01T11:00:00.000Z");
  assert.equal(sessionState(session, Date.parse("2027-01-01T09:59:59.999Z")), "upcoming");
  assert.equal(sessionState(session, Date.parse("2027-01-01T10:00:00.000Z")), "ongoing");
  assert.equal(sessionState(session, Date.parse("2027-01-01T10:59:59.999Z")), "ongoing");
  assert.equal(sessionState(session, Date.parse("2027-01-01T11:00:00.000Z")), "completed");
});
test("Session duration helpers format minutes and hours consistently", () => {
  const session = row("a", "Workshop", "2027-01-01T10:00:00.000Z", "2027-01-01T11:30:00.000Z");
  assert.equal(sessionMinutes(session), 90);
  assert.equal(sessionDuration(30), "30m");
  assert.equal(sessionDuration(60), "1h");
  assert.equal(sessionDuration(90), "1h 30m");
  assert.equal(sessionDuration(125), "2h 5m");
});
test("Session filtering applies day, status and free-text criteria and stays chronological", () => {
  const rows = [
    row("b", "Design review", "2027-01-02T12:00:00.000Z", "2027-01-02T13:00:00.000Z", { venue: "Room B", speaker: "Mira" }),
    row("a", "Opening ceremony", "2027-01-02T09:00:00.000Z", "2027-01-02T10:00:00.000Z", { venue: "Main hall", speaker: "Aarav" }),
    row("c", "Closing", "2027-01-03T16:00:00.000Z", "2027-01-03T17:00:00.000Z", { venue: "Auditorium", speaker: "Mira" })
  ];
  const now = Date.parse("2027-01-02T08:00:00.000Z");
  assert.deepEqual(filterSessions(rows, {}, dateKey, now).map(x => x.id), ["a", "b", "c"]);
  assert.deepEqual(filterSessions(rows, { day: "2027-01-02" }, dateKey, now).map(x => x.id), ["a", "b"]);
  assert.deepEqual(filterSessions(rows, { status: "upcoming" }, dateKey, now).map(x => x.id), ["a", "b", "c"]);
  assert.deepEqual(filterSessions(rows, { query: "mira" }, dateKey, now).map(x => x.id), ["b", "c"]);
  assert.deepEqual(filterSessions(rows, { query: "room b" }, dateKey, now).map(x => x.id), ["b"]);
});
test("Programme Studio includes live spotlight, pass-type access labels and responsive layouts", () => {
  const studio = readFileSync(new URL("../assets/js/sessions-studio.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../assets/css/sessions-studio.css", import.meta.url), "utf8");
  for (const feature of ["ssFocusPanel", "ssNextTitle", "HAPPENING NOW", "PROGRAMME COMPLETE", "ss-access-chip", "data-layout=\"grid\"", "gp_set_session_pass_types"]) {
    assert.ok(studio.includes(feature), "Missing session studio feature: " + feature);
  }
  for (const selector of [".ss-focus", ".ss-focus-time", ".ss-access-chip", ".ss-list[data-layout=grid]", "@media(max-width:640px)", "prefers-reduced-motion"]) {
    assert.ok(css.includes(selector), "Missing responsive programme styling: " + selector);
  }
});
