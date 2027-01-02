import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const js = readFileSync(new URL("../assets/js/organiser.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../assets/css/entrygo-workspaces.css", import.meta.url), "utf8");
const passCommandCss = readFileSync(new URL("../assets/css/entrygo-pass-command.css", import.meta.url), "utf8");
const eventCommandCss = readFileSync(new URL("../assets/css/entrygo-event-command.css", import.meta.url), "utf8");
const accountCommandCss = readFileSync(new URL("../assets/css/entrygo-account-command.css", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

test("Home routes expose public landing and signed-in quick actions", () => {
  for (const marker of ["orbit-landing-v2", "orbit-hero-v2", "orbit-home-workspace", "orbit-home-quick", "Team invitations", "Gate scanner"]) {
    assert.ok(js.includes(marker), "Missing home experience: " + marker);
  }
  for (const selector of [".orbit-landing-v2", ".orbit-home-head", ".orbit-home-quick", ".orbit-home-action", "@media(max-width:600px)"]) {
    assert.ok(css.includes(selector), "Missing Home design: " + selector);
  }
});

test("Passes route retains core attendance, bulk actions, and paid-pass-safe deletion", () => {
  const start = js.indexOf("async function passManagementView(");
  const end = js.indexOf("\\nfunction pmIcon", start);
  const page = js.slice(start, end > start ? end : start + 6000);
  for (const marker of ["pm-hero-v2", "pm-metrics-v2", "pm-directory-v2", "pm-command-v3", "pm-ops-ribbon", "renderPassTools(state)", "renderList(state)", "startLive(state)"]) {
    assert.ok(page.includes(marker), "Missing Passes workspace feature: " + marker);
  }
  assert.ok(js.includes("gp_passes_delete"));
  assert.ok(js.includes("Paid passes are protected"));
  for (const selector of [".pm-hero-v2", ".pm-metrics-v2", ".pm-directory-v2", ".pm-passlist>li", "@media(max-width:480px)"]) {
    assert.ok(css.includes(selector), "Missing Passes design: " + selector);
  }
  assert.ok(passCommandCss.includes(".pm-command-v3 .pm-ops-ribbon"));
  assert.ok(passCommandCss.includes(".pm-command-v3 .pm-metric"));
});

test("Event Editor preserves event save and branding preview while receiving studio styling", () => {
  const start = js.indexOf("async function eventForm(");
  const end = js.indexOf("\\n// ─────", start);
  const page = js.slice(start, end > start ? end : start + 24000);
  for (const marker of ["ef-studio-v2", "ef-hero-v2", "ef-preview", "previewCard", "update(row)", "saveBtn"]) {
    assert.ok(page.includes(marker), "Missing Event Editor feature: " + marker);
  }
  for (const selector of [".ef-hero-v2", ".ef-layout", ".ef-preview", ".ef-save", "@media(max-width:760px)"]) {
    assert.ok(css.includes(selector), "Missing Event Editor design: " + selector);
  }
});


test("Event Overview route receives the responsive Event Operations Desk design", () => {
  const start = js.indexOf("async function eventView(");
  const end = js.indexOf("function dailySchedule(", start);
  const page = js.slice(start, end > start ? end : start + 18000);
  for (const marker of ["eo-hero", "orbitOpenGate", "eventCapacity", "lcToggle", "lcArchive", "/registrations", "/sessions", "renderEventPanels(state)", "startLive(state)"]) {
    assert.ok(page.includes(marker), "Event Overview workflow missing: " + marker);
  }
  for (const selector of ["--eo-accent:#68e4db", ".eo-hero:before", ".eo-metrics", ".eo-main #eventCapacity", ".eo-main .sc-agenda-link", "@media(max-width:540px)"]) {
    assert.ok(eventCommandCss.includes(selector), "Missing Event Overview design: " + selector);
  }
  assert.ok(index.includes("assets/css/entrygo-event-command.css"));
  assert.ok(sw.includes("./assets/css/entrygo-event-command.css"));
});

test("Home and Profile routes use the Account Command Centre visual system", () => {
  const homeStart = js.indexOf("async function listView(");
  const homeEnd = js.indexOf("function orbitMetric(", homeStart);
  const home = js.slice(homeStart, homeEnd > homeStart ? homeEnd : homeStart + 15000);
  for (const marker of ["home-command-v3", "home-main-v3", "ORGANISER COMMAND CENTRE", "Your command centre", "orbitEventSearch", "orbitEventStatus", "orbitEventSort", "orbitEventGrid"]) {
    assert.ok(home.includes(marker), "Home route feature missing: " + marker);
  }
  const profileStart = js.indexOf("async function organiserProfile(");
  const profileEnd = js.indexOf("\\nfunction route()", profileStart);
  const profile = js.slice(profileStart, profileEnd > profileStart ? profileEnd : profileStart + 9000);
  for (const marker of ["op-command-v3", "op-cover-v3", "opAvatar", "opForm", "opReset", "opSave", "opSecurity", "opActivity", "opSignout", "updateUser"]) {
    assert.ok(profile.includes(marker), "Profile route feature missing: " + marker);
  }
  for (const selector of [".orbit-home-head", ".orbit-home-action", ".orbit-home-main .orbit-event-grid", ".op-command-v3 .op-cover-v3", ".op-command-v3 .op-avatar", ".op-command-v3 .op-field .input", "@media(max-width:560px)"]) {
    assert.ok(accountCommandCss.includes(selector), "Missing Home/Profile design: " + selector);
  }
  assert.ok(index.includes("assets/css/entrygo-account-command.css"));
  assert.ok(sw.includes("./assets/css/entrygo-account-command.css"));
});

test("New workspace stylesheet is loaded and included in offline cache", () => {
  assert.ok(index.includes("assets/css/entrygo-workspaces.css?v=20270101"));
  assert.ok(index.includes("assets/css/entrygo-pass-command.css?v=20270101"));
  assert.ok(sw.includes("./assets/css/entrygo-workspaces.css"));
  assert.ok(sw.includes("./assets/css/entrygo-pass-command.css"));
  assert.ok(sw.includes("entrygo-pwa-security-scanner-70"));
});
