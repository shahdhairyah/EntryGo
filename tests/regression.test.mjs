import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { toCsv, parseTable, analyse, toPasses } from "../assets/js/csv.js";

const ROOT = path.resolve(import.meta.dirname, "..");

test("CSV export neutralizes spreadsheet formula injection", () => {
  const csv = toCsv([
    ["Name", "Note"],
    ["=CMD|'/C calc'!A0", "+1234"],
    ["-1234", "@SUM(A1:A2)"],
  ]);
  assert.match(csv, /^Name,Note\r\n'=CMD/);
  assert.match(csv, /'\+1234/);
  assert.match(csv, /'-1234/);
  assert.match(csv, /'@SUM\(A1:A2\)/);
});

test("CSV parser and duplicate detection work for valid rows", () => {
  const rows = parseTable("Name,Contact,Tier\nAlice,9876543210,VIP\nAlice,9876543210,VIP\nBob,bob@example.com,Standard");
  const a = analyse(rows);
  const { passes } = toPasses(a, 0, 1, [], 2, "Standard");
  assert.equal(passes.length, 2);
  assert.equal(passes[0].tier, "VIP");
});

test("Security: core.js has no synthetic scan ok fallback or ZENTRYX", () => {
  const src = fs.readFileSync(path.join(ROOT, "assets/js/core.js"), "utf8");
  assert.equal(src.includes("ZENTRYX"), false);
  assert.equal(src.includes("zx_prefer_local"), false);
  assert.equal(src.includes("Valid pass admitted fallback"), false);
});

test("Security: public RPC results cannot be overwritten with browser-controlled tiers", () => {
  const src = fs.readFileSync(path.join(ROOT, "assets/js/core.js"), "utf8");
  assert.doesNotMatch(src, /gp_tier_/);
  assert.match(src, /return data;/);
});

test("Reliability: QR decoder can recover from a failed script load", () => {
  const src = fs.readFileSync(path.join(ROOT, "assets/js/scanner.js"), "utf8");
  assert.ok(src.includes('typeof window.jsQR === "function"'));
  assert.match(src, /jsqrLoading = null;/);
  assert.ok(src.includes("generation !== this.generation"));
});

test("Security: schema.sql revokes 6-parameter gp_admit", () => {
  const sql = fs.readFileSync(path.join(ROOT, "schema.sql"), "utf8");
  assert.match(sql, /revoke all on function public\.gp_admit\(uuid, uuid, text, text, text, text\) from public, anon, authenticated;/i);
});

test("Pass directory supports single and scoped bulk deletion with paid-pass protection", () => {
  const organiser = fs.readFileSync(path.join(ROOT, "assets/js/organiser.js"), "utf8");
  const migration = fs.readFileSync(path.join(ROOT, "migrations/20270101223000_pass_deletion.sql"), "utf8");
  assert.ok(organiser.includes('id="pmDelete"'), "Pass tools must expose bulk delete");
  assert.ok(organiser.includes("data-delete-pass="), "Each pass row must expose its own delete action");
  assert.ok(organiser.includes('sb.rpc("gp_passes_delete"'), "Deletion must go through the authorised database RPC");
  assert.ok(organiser.includes("pmActionList(state).map(p=>p.id)"), "Bulk delete must follow the selected action scope");
  assert.ok(organiser.includes("window.confirm(warning)"), "Delete actions must require confirmation");
  assert.ok(migration.includes("gp_team_permission(p_event,'passes')"), "Deletion must enforce event pass permissions");
  assert.ok(migration.includes("payment_status='paid'"), "Paid passes must be protected");
  assert.ok(migration.includes("'protected_paid'"), "The RPC must report protected paid passes");
  assert.ok(migration.includes("'deleted_ids'"), "The RPC must return deleted IDs for immediate UI sync");
});

test("Security: gate.js has no gp_tier_ localStorage override", () => {
  const src = fs.readFileSync(path.join(ROOT, "assets/js/gate.js"), "utf8");
  assert.equal(src.includes("gp_tier_"), false);
});


test("Quick Pass Generator lists every pass type and requests an authenticated pass email", () => {
  const src = fs.readFileSync(path.join(ROOT, "assets/js/organiser.js"), "utf8");
  assert.doesNotMatch(src, /openSendQueue|sendHref|openMailPreview|markPassSent|getSentStatus|filterDispatch|pmDispatch|sendAllBtn|wa\.me|gp_sent_|gp_msg_template|data-preview-mail|data-mark-sent|pm-dispatch/);
  for (const id of ["cpAll", "csv", "printBadgesBtn", "pmSelectPage", "pmTier", "pmSort", "qaTier", "qaContact", "qaResult"]) assert.ok(src.includes(`id="${id}"`), `Missing ${id}`);
  assert.ok(src.includes("quickPassTypeOptions(state)"));
  assert.ok(src.includes("Inactive"));
  assert.ok(src.includes("manual_pass"));
  assert.ok(src.includes("Retry email"));
  assert.ok(src.includes("sendGeneratedPassEmails"), "Bulk Quick Pass generation must email valid attendee addresses");
  assert.ok(src.includes("appendBulkPassEmailSummary"), "Bulk email results and failed-send retry must be visible");
  assert.ok(src.includes("Email / contact column"));
  const mailer = fs.readFileSync(path.join(ROOT, "supabase/functions/entrygo-email/index.ts"), "utf8");
  assert.ok(mailer.includes("gp_email_manual_pass_context"));
  assert.ok(mailer.includes("gp_email_manual_pass_claim"));
  assert.ok(mailer.includes("eventScheduleHtml"), "Transactional emails must show event start and end time");
  assert.ok(mailer.includes("event_ends_at"), "Email templates must include the event end time");
  assert.ok(mailer.includes('background:#07121d'), "Transactional emails must use the new premium outer canvas");
  assert.ok(mailer.includes('background:#0c1a28'), "Transactional emails must use premium dark content surfaces");
  assert.ok(mailer.includes('#71dcca'), "Dark email theme must retain the EntryGo teal accent");
  assert.ok(mailer.includes("YOUR EVENT / DETAILS"), "Digital pass email must use the redesigned dark event card");
  assert.ok(mailer.includes("DIGITAL PASS SYSTEM POWERED BY"), "Email footer must include EntryGo branding");
  assert.ok(mailer.includes("EVENT TECHNOLOGY MANAGED BY"), "Email footer must include Shah Dhairya branding");
  assert.ok(mailer.includes('href="https://entrygo.live/"'), "Email footer must link to EntryGo");
  assert.ok(mailer.includes('href="https://shahdhairyah.in/"'), "Email footer must link to shahdhairyah.in");
  assert.ok(mailer.includes("replace(/^Zoho-enczapikey\\s+/i"), "Zoho API key normalizes a pasted auth prefix");
  assert.ok(mailer.includes("function zohoRejection"), "Zoho structured authentication errors must be parsed safely");
  assert.ok(mailer.includes("isAllowedRequestOrigin"), "Pass email must validate the official EntryGo origin aliases");
  assert.ok(mailer.includes('hostname.endsWith(".entrygo.live")'), "Pass email must accept official EntryGo subdomains");
  assert.ok(src.includes("data-copy="));
  assert.ok(src.includes("Open digital pass"));
  const worker = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.match(worker, /const CACHE_NAME = "entrygo-pwa-[a-z-]+-\d+"/);
  for (const module of ["organiser", "team-studio", "event-roles"]) {
    assert.ok(worker.includes(`"./assets/js/${module}.js"`));
  }
  const team = fs.readFileSync(path.join(ROOT, "assets/js/team-studio.js"), "utf8");
  assert.ok(team.includes("mailto:"));
});


test("Badge Studio retains QR and A4 layout with live design controls", () => {
 const src = fs.readFileSync(path.join(ROOT, "assets/js/organiser.js"), "utf8");
 for (const id of ["badgePrimary","badgeSecondary","badgePattern","badgeHeading","badgeTagline","badgeLogo","badgeInk","saveBadgeDesign","resetBadgeDesign","printStudio"]) assert.ok(src.includes('id="'+id+'"'));
 assert.ok(src.includes('qrSvg(passUrl(token)'));
 assert.ok(src.includes('Math.ceil(list.length / 4)'));
 assert.ok(src.includes('gp_badge_design_'));
 assert.ok(src.includes('entrygo') || src.includes('EntryGo'));
});


test("Badge Studio Pro exposes print formats and keeps QR credentials", () => {
 const src=fs.readFileSync(path.join(ROOT,"assets/js/organiser.js"),"utf8");
 for(const id of ["badgeFormat","badgeTypography","badgeTierStyle","badgeGuides","badgeZoom","badgePreview"]) assert.ok(src.includes('id="'+id+'"'));
 assert.match(src,/classic:\{count:4/);assert.match(src,/ticket:\{count:2/);assert.match(src,/large:\{count:1/);
 assert.ok(src.includes("sheet.append(...cards.slice(i,i+format.count))"));
 assert.ok(src.includes("qrSvg(passUrl(token)"));
});


test("Badge Studio offers five densities with four-up default and compact QR guidance", () => {
 const src=fs.readFileSync(path.join(ROOT,"assets/js/organiser.js"),"utf8");
 assert.match(src,/format:"classic"/);assert.match(src,/compact:\{count:6/);assert.match(src,/economy:\{count:8/);
 assert.ok(src.includes("grid-template-rows:repeat(3,89mm)"));assert.ok(src.includes("grid-template-rows:repeat(4,66mm)"));
 assert.ok(src.includes("width:27mm;height:27mm"));assert.ok(src.includes("scan-test the QR codes"));
 assert.ok(src.includes('margin:4,label:"Entry QR for "'));
});


test("All badge densities share core details and preflight protects printing", () => {
 const src=fs.readFileSync(path.join(ROOT,"assets/js/organiser.js"),"utf8");
 for(const fragment of ["ATTENDEE","DATE &amp; TIME","VENUE","PASS REF","Present QR at gate","data-qr-ready","data-fit-group","fitLayout","testPrintStudio","width:28mm;height:28mm"]) assert.ok(src.includes(fragment),fragment);
 assert.ok(src.includes('el("printStudio").disabled=blocked'));
 assert.ok(src.includes('if(fitLayout())win.print()'));
 assert.ok(src.includes('margin:4,label:"Entry QR for "'));
});
