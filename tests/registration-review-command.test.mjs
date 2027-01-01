import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const review = readFileSync(new URL("../assets/js/registration-review.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../assets/css/registration-review-command.css", import.meta.url), "utf8");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

test("Registration review route receives the command-centre visual layer", () => {
  assert.ok(review.includes("rr-command-v2"));
  assert.ok(review.includes("ENTRYGO / REVIEW OPERATIONS"));
  assert.ok(index.includes("assets/css/registration-review-command.css?v=20270101"));
  for (const selector of [".rr-command-v2 .rr-hero", ".rr-command-v2 .rr-kpis", ".rr-command-v2 .rr-directory", ".rr-command-v2 .rr-dialog", "@media(max-width:650px)"]) {
    assert.ok(css.includes(selector), "Missing review experience style: " + selector);
  }
});

test("Review decisions and server-side data workflow remain present", () => {
  for (const marker of ["reviewQuery(sb,id,v)", "gp_registrations", "data-rr-decision", "data-rr-confirm", "data-rr-resend", "gp_registration_review", "rrRefresh", "rrPrev", "rrNext"]) {
    assert.ok(review.includes(marker), "Registration review workflow missing: " + marker);
  }
});

test("Registration review stylesheet is included in the offline cache generation", () => {
  assert.ok(sw.includes("./assets/css/registration-review-command.css"));
  assert.match(sw, /entrygo-pwa-security-scanner-63/);
});
