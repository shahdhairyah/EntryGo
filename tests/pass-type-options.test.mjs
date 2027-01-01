import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { passTypeOptions, passHasType } from "../assets/js/pass-type-options.js";

test("Pass type filters display the selected event catalog, not static VIP/Standard options", () => {
  const catalog = [
    { name: "HOD & TEACHER", is_active: true },
    { name: "Media Team", is_active: true },
    { name: "CVMU TEAM", is_active: true },
    { name: "Student", is_active: false }
  ];
  const passes = [{ tier: "CVMU TEAM" }, { tier: "Media Team" }, { tier: "Student" }, { tier: "Legacy Speaker" }];
  const options = passTypeOptions(catalog, passes);
  assert.deepEqual(options.map(t=>t.name), ["HOD & TEACHER","Media Team","CVMU TEAM","Student","Legacy Speaker"]);
  assert.equal(options[3].active,false);
  assert.equal(options[4].archived,true);
  assert.equal(options.some(t=>t.name==="VIP"),false);
});
test("Exact matching never collapses custom backstage or VIP-like categories", () => {
  assert.equal(passHasType({ tier: "BACKSTAGE TEAM" }, "BACKSTAGE TEAM"),true);
  assert.equal(passHasType({ tier: "BACKSTAGE TEAM" }, "Backstage"),false);
  assert.equal(passHasType({ tier: "CVMU VIP TEAM" }, "VIP"),false);
  assert.equal(passHasType({ tier: "HOD & TEACHER" }, "HOD & TEACHER"),true);
  assert.equal(passHasType({ tier: "HOD & TEACHER" }, "Student"),false);
  assert.equal(passHasType({ tier: "HOD & TEACHER" }, "all"),true);
});
test("Legacy unlabelled issued passes remain available as Standard", () => {
  assert.equal(passHasType({tier:null},"Standard"),true);
  assert.deepEqual(passTypeOptions([],[{tier:null}]).map(t=>t.name),["Standard"]);
  assert.deepEqual(passTypeOptions([],[]),[]);
});
test("Pass management uses catalog-driven filters and explicitly surfaces failures", () => {
  const organiser=readFileSync(new URL("../assets/js/organiser.js",import.meta.url),"utf8");
  assert.match(organiser,/typeFilterOptions=\[\["all","All pass types"\]/);
  assert.match(organiser,/passHasType\(p,tier\)/);
  assert.match(organiser,/if\(catalog\.error\)throw new Error/);
  assert.doesNotMatch(organiser,/\[\["all","All tiers"\],\["vip","VIP"\]/);
});


test("Pass Type Studio provides a searchable, capacity-aware credential catalogue", () => {
  const studio = readFileSync(new URL("../assets/js/pass-types-studio.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../assets/css/pass-types-studio.css", import.meta.url), "utf8");
  for (const feature of ["ptSearch", "ptStatus", "ptSort", "ptCreate", "ptPreview", "data-duplicate", "data-default", "pt-capacity-track", "pt-type-stats"]) {
    assert.ok(studio.includes(feature), "Missing Pass Type Studio feature: " + feature);
  }
  for (const field of ["issued", "admitted", "reserved", "applications"]) {
    assert.ok(studio.includes(field), "Missing pass type analytics: " + field);
  }
  assert.ok(studio.includes("capacity cannot be lower") || studio.includes("Capacity cannot be lower"), "Capacity edits must not fall below existing usage");
  assert.ok(studio.includes("registrations. Pause it instead"), "Types referenced by issued passes or applications must be retained");
  assert.ok(studio.includes("Existing QR passes remain valid"), "Pausing a type must preserve existing QR passes");
  for (const selector of [".pt-hero", ".pt-overview", ".pt-type-card", ".pt-editor-layout", "@media(max-width:520px)", "prefers-reduced-motion"]) {
    assert.ok(css.includes(selector), "Missing responsive studio styling: " + selector);
  }
});
