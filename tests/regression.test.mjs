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

test("Security: schema.sql revokes 6-parameter gp_admit", () => {
  const sql = fs.readFileSync(path.join(ROOT, "schema.sql"), "utf8");
  assert.match(sql, /revoke all on function public\.gp_admit\(uuid, uuid, text, text, text, text\) from public, anon, authenticated;/i);
});

test("Security: gate.js has no gp_tier_ localStorage override", () => {
  const src = fs.readFileSync(path.join(ROOT, "assets/js/gate.js"), "utf8");
  assert.equal(src.includes("gp_tier_"), false);
});
