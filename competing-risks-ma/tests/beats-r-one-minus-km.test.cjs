// B4 (protocol section 7): the app reports 1 - KM next to the Aalen-Johansen CIF so the overestimation is visible;
// cmprsk::cuminc reports only the CIF. 1 - KM itself matches survival::survfit (parity checks in compare.cjs).
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const api = require("../../shared/competing-risks-ma.js");
const { oracle } = require("./compare.cjs");

test("1 - KM >= CIF in every arm, greater once competing events precede the horizon, equal without competing events", () => {
  let n = 0, greater = 0, equalNoComp = 0;
  for (const s of oracle.sets) for (const st of s.studies) for (const h of [].concat(s.horizons)) {
    const a = api.analyseStudy(st, h);
    for (const arm of [0, 1]) {
      const c = a.cif && a.cif["arm" + arm], km = a.cif && a.cif["km1_arm" + arm];
      if (!c || !c.ok) continue;
      n++;
      assert.ok(km >= c.est - 1e-12);
      if (s.id === "S1-no-competing") { assert.ok(Math.abs(km - c.est) < 1e-12); equalNoComp++; }
      if (km > c.est + 1e-12) greater++;
    }
  }
  console.log(`  ${n} arm-horizons; 1-KM > CIF in ${greater}; equal in all ${equalNoComp} arms without competing events`);
  assert.ok(greater > 100);
  assert.ok(equalNoComp > 0);
});

test("mgus2 example: 1 - KM overstates 10-year progression risk and the study table reports both", () => {
  const set = oracle.sets.find((s) => s.id === "C1-mgus2");
  const a = api.analyseStudy(set.studies[2], 120);
  assert.ok(a.cif.km1_arm0 > a.cif.arm0.est);
  console.log(`  ${set.studies[2].label} women at 120 months: CIF ${a.cif.arm0.est.toFixed(4)} vs 1-KM ${a.cif.km1_arm0.toFixed(4)}`);
});
