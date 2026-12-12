// BR4: metafor's escalc(measure = "IRR") offers only the Poisson variance 1/x1 + 1/x2, which treats every
// recurrent event as independent. On three open patient-level data sets (survival::cgd by hospital,
// survival::bladder1, frailtypack::readmission by Dukes stage) the reference is the patient-level negative-binomial
// SE (MASS negative.binomial(theta), tests/oracle.R). The app's overdispersion-corrected SE, computed from
// aggregate counts plus phi only, reproduces it; escalc's SE does not.
// This is a capability difference of the default IRR pipeline: an R user can supply their own vi to rma().
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const E = require("../../shared/recurrent-events-ma.js");
const C = require("./compare.cjs");

const strata = [];
for (const d of C.oracle.datasets.filter((x) => x.ipd)) {
  const res = E.analyse(C.rowsOf(d));
  d.rows.forEach((r, i) => {
    const s = d.ipd.strata.find((q) => q.label === r.label);
    if (!s) return;
    const a = res.studies.find((t) => t.label === r.label);
    strata.push({ id: d.id + " " + r.label, ipd: s.nb_se, escalcSE: Math.sqrt([].concat(d.escalc.vi)[i]), app: Math.sqrt(a.vNB) });
  });
}
const relErr = (x, ref) => Math.abs(x / ref - 1);

test("11 strata with events in both arms are compared", () => assert.equal(strata.length, 11));

const inBand = (x, ref) => x / ref >= 0.8 && x / ref <= 1.25;   // pre-registered P7 band

test("app NB SE inside the pre-registered [0.80, 1.25] band of the patient-level NB SE in 11/11 strata", () => {
  for (const s of strata) assert.ok(inBand(s.app, s.ipd), s.id + " " + s.app + " vs " + s.ipd);
});

test("escalc Poisson SE is outside that band in 4/11 strata (bladder1 and all three readmission strata)", () => {
  const out = strata.filter((s) => !inBand(s.escalcSE, s.ipd)).map((s) => s.id);
  assert.equal(out.length, 4, out.join(", "));
});

test("escalc Poisson SE is below the patient-level NB SE in every stratum; its worst error is over 5x the app's", () => {
  for (const s of strata) assert.ok(s.escalcSE < s.ipd, s.id);
  const worst = Math.max(...strata.map((s) => relErr(s.escalcSE, s.ipd)));
  const worstApp = Math.max(...strata.map((s) => relErr(s.app, s.ipd)));
  console.log("max relative SE error: escalc (Poisson) " + worst.toFixed(3) + ", app (NB) " + worstApp.toFixed(3));
  assert.ok(worst > 0.3);
  assert.ok(worstApp < worst / 5);
});

test("pooled: overdispersion widens the CI materially where phi is large (readmission, phi ~ 1.55)", () => {
  const d = C.oracle.datasets.find((x) => x.id === "C5_readmission_by_dukes");
  const r = E.analyse(C.rowsOf(d));
  assert.ok(r.nb.se / r.poisson.se > 1.5, String(r.nb.se / r.poisson.se));
});
