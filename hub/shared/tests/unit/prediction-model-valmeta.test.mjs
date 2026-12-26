// prediction-model-ma: shared/prediction-model.js against metamisc 0.4.0 (ccalc, oecalc, valmeta) and
// metafor 4.8-0. Reference: prediction-model-ma/validate/valmeta-reference.json, written by
// valmeta-reference.R in the same folder (33 data sets).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
const PM = require(path.join(root, "shared/prediction-model.js"));
const ref = JSON.parse(readFileSync(path.join(root, "prediction-model-ma/validate/valmeta-reference.json"), "utf8"));

const R = (v) => (v === "NA" || v === "NaN" || v == null ? NaN : v === "Inf" ? Infinity : v === "-Inf" ? -Infinity : v);
const scaled = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
const worst = { study: 0, sdlp: 0, moment: 0, iter: 0, metaforDefault: 0 };
function same(got, want, tol, what, bucket) {
  want = R(want);
  if (Number.isNaN(want)) { assert.ok(got == null || Number.isNaN(got), `${what}: R has no value, page has ${got}`); return; }
  assert.ok(typeof got === "number" && !Number.isNaN(got), `${what}: R has ${want}, page has no value`);
  const e = scaled(got, want);
  if (bucket) worst[bucket] = Math.max(worst[bucket], e);
  assert.ok(e <= tol, `${what}: page ${got}, R ${want}, scaled difference ${e.toExponential(2)}`);
}
const crows = (d) => d.label.map((_, i) => ({ cstat: R(d.cstat[i]), se: R(d["cstat.se"][i]), cilb: R(d["cstat.cilb"][i]), ciub: R(d["cstat.ciub"][i]),
  cilv: R(d["cstat.cilv"][i]), sdLP: R(d["sd.LP"][i]), N: R(d.N[i]), O: R(d.O[i]), Po: R(d.Po[i]) }));
const orows = (d) => d.label.map((_, i) => ({ OE: R(d.OE[i]), se: R(d["OE.se"][i]), cilb: R(d["OE.cilb"][i]), ciub: R(d["OE.ciub"][i]), cilv: R(d["OE.cilv"][i]),
  EO: R(d.EO[i]), EOse: R(d["EO.se"][i]), N: R(d.N[i]), O: R(d.O[i]), E: R(d.E[i]), Po: R(d.Po[i]), Pose: R(d["Po.se"][i]), Pe: R(d.Pe[i]) }));
const hasSd = (set) => set.data["sd.LP"].some((v) => !Number.isNaN(R(v)));
const cScale = (m) => (m === "normal/logit" ? "logit" : "identity");
const oScale = (m) => (m === "normal/log" ? "log" : "identity");
// R's fits use a tight stopping rule (see the R script). Closed-form estimators agree to rounding, iterative
// ones to 1e-8. A c-statistic derived from the SD of the linear predictor carries metamisc's integration
// error of 2e-10 into everything computed from it.
const fitTol = (method, hasSd) => (hasSd ? 1e-6 : ["DL", "HE", "HS", "SJ", "FE"].includes(method) ? 1e-10 : 1e-8);

function checkStudy(got, st, what, bucket, withSeSource) {
  got.forEach((g, i) => {
    const sd = st.source[i] === "std.dev(LP)", tol = sd ? 1e-6 : 1e-11, b = sd ? "sdlp" : bucket;
    same(g.theta, st.theta[i], tol, `${what} row ${i + 1} theta`, b);
    same(g.se, st.se[i], tol, `${what} row ${i + 1} SE`, b);
    same(g.cilb, st.cilb[i], tol, `${what} row ${i + 1} lower`, b);
    same(g.ciub, st.ciub[i], tol, `${what} row ${i + 1} upper`, b);
    assert.equal(g.source, st.source[i], `${what} row ${i + 1} source`);
    if (withSeSource && !Number.isNaN(R(st.se[i]))) assert.equal(g.seSource, st.se_source[i], `${what} row ${i + 1} SE source`);
  });
}
function checkFit(v, f, what, hasSd, tolOverride, bucketOverride) {
  const tol = tolOverride || fitTol(f.method, hasSd), bucket = bucketOverride || (hasSd ? "sdlp" : tol < 1e-9 ? "moment" : "iter");
  assert.equal(v.fit.k, f.k, `${what} k`);
  same(v.fit.b, f.b, tol, `${what} estimate (analysis scale)`, bucket);
  same(v.fit.se, f.se, tol, `${what} SE`, bucket);
  same(v.fit.tau2, f.tau2, tol, `${what} tau2`, bucket);
  same(v.fit.QE, f.QE, hasSd ? 1e-7 : 1e-10, `${what} Q`);
  same(v.est, f.est, tol, `${what} estimate`, bucket);
  same(v.ciLb, f.ci_lb, tol, `${what} CI lower`, bucket);
  same(v.ciUb, f.ci_ub, tol, `${what} CI upper`, bucket);
  same(v.piLb, f.pi_lb, tol, `${what} PI lower`, bucket);
  same(v.piUb, f.pi_ub, tol, `${what} PI upper`, bucket);
}

test("the reference was made by metamisc's own code and has the expected size", () => {
  assert.match(ref.versions.metamisc, /^0\.4\.0/);
  assert.equal(ref.counts.data_sets, 33);
  assert.equal(ref.counts.failed, 0);
  assert.ok(ref.counts.pooled_fits >= 1400);
});

test("c-statistic: study values as ccalc (logit and identity, Newcombe 4 and Hanley-McNeil 2, two levels)", () => {
  let n = 0;
  for (const [name, set] of Object.entries(ref.cstat)) {
    const rows = crows(set.data);
    for (const st of set.study) {
      const got = PM.cstat(rows, { scale: cScale(st.model), level: st.level, approx: st.approx, asMetamisc: true });
      checkStudy(got, st, `cstat ${name} ${st.model} approx ${st.approx} level ${st.level}`, "study", true); n++;
    }
  }
  assert.equal(n, 15 * 8);
});

test("c-statistic: pooled results as valmeta (9 estimators, Hartung-Knapp and z, prediction interval)", () => {
  let n = 0;
  for (const [name, set] of Object.entries(ref.cstat)) {
    const rows = crows(set.data);
    for (const f of set.fits) {
      const v = PM.valmeta("cstat", rows, { scale: cScale(f.model), method: f.method, test: f.test, level: f.level, asMetamisc: true });
      checkFit(v, f, `cstat ${name} ${f.model} ${f.method} ${f.test} ${f.level}`, hasSd(set)); n++;
    }
  }
  assert.equal(n, 15 * 44);
});

test("c-statistic from the SD of the linear predictor, logit scale: the page uses c in the variance formula (metamisc uses logit c)", () => {
  let nStudy = 0, nFit = 0, differs = 0;
  for (const [name, set] of Object.entries(ref.cstat)) {
    if (!set.fixed) continue;
    const rows = crows(set.data);
    for (const st of set.fixed.study) {
      const got = PM.cstat(rows, { scale: "logit", level: st.level, approx: st.approx });
      checkStudy(got, st, `fixed ${name} approx ${st.approx} level ${st.level}`, "study", true); nStudy++;
      const asPkg = PM.cstat(rows, { scale: "logit", level: st.level, approx: st.approx, asMetamisc: true });
      got.forEach((g, i) => { if (!(Math.abs(g.se - asPkg[i].se) < 1e-12)) differs++; });
    }
    for (const f of set.fixed.fits) {
      const v = PM.valmeta("cstat", rows, { scale: "logit", method: f.method, test: f.test, level: f.level });
      checkFit(v, f, `fixed ${name} ${f.method} ${f.test}`, true); nFit++;
    }
  }
  assert.equal(nStudy, 8); assert.equal(nFit, 36);
  assert.ok(differs > 0, "the package and the corrected standard errors should differ for these rows");
  // On the identity scale the package is right, and the delta method links the two scales.
  const d = ref.cstat.sd_lp, rows = crows(d.data);
  const id = PM.cstat(rows, { scale: "identity" }), lg = PM.cstat(rows, { scale: "logit" });
  id.forEach((s, i) => assert.ok(Math.abs(lg[i].se - s.se / (s.theta * (1 - s.theta))) < 1e-14));
});

test("total O:E ratio: study values as oecalc (all twelve routes, log and identity, two levels)", () => {
  let n = 0; const seen = new Set();
  for (const [name, set] of Object.entries(ref.oe)) {
    const rows = orows(set.data);
    for (const st of set.study) {
      const got = PM.oe(rows, { scale: oScale(st.model), level: st.level });
      checkStudy(got, st, `OE ${name} ${st.model} level ${st.level}`, "study", false); n++;
      got.forEach((g, i) => {
        if (!Number.isNaN(g.se)) seen.add(g.source);
        same(g.O, st.O[i], 1e-12, `OE ${name} row ${i + 1} O`); same(g.E, st.E[i], 1e-12, `OE ${name} row ${i + 1} E`); same(g.N, st.N[i], 1e-12, `OE ${name} row ${i + 1} N`);
      });
    }
  }
  assert.equal(n, 18 * 4);
  for (const r of PM.OE_ROUTES.slice(0, 11)) assert.ok(seen.has(r), `no reference row uses the route "${r}"`);
});

test("total O:E ratio: pooled results as valmeta (9 estimators, Hartung-Knapp and z, prediction interval)", () => {
  let n = 0;
  for (const [name, set] of Object.entries(ref.oe)) {
    const rows = orows(set.data);
    for (const f of set.fits) {
      const v = PM.valmeta("OE", rows, { scale: oScale(f.model), method: f.method, test: f.test, level: f.level });
      checkFit(v, f, `OE ${name} ${f.model} ${f.method} ${f.test} ${f.level}`); n++;
    }
  }
  assert.equal(n, 18 * 44);
});

test("EuroSCORE II (Guida 2014, in metamisc): the published summary values", () => {
  const c = PM.valmeta("cstat", crows(ref.cstat.euroscore.data), {});
  assert.equal(c.fit.k, 23);
  assert.ok(Math.abs(c.est - 0.7889) < 5e-4, `summary c ${c.est}`);
  const o = PM.valmeta("OE", orows(ref.oe.euroscore.data), {});
  assert.ok(o.est > 1 && o.est < 1.2, `summary O:E ${o.est}`);
  assert.ok(o.piLb < o.ciLb && o.piUb > o.ciUb);
});

test("metafor with its default stopping rule: the iterative estimators stop within 2e-3 of the page", () => {
  let n = 0;
  for (const [measure, sets] of [["cstat", ref.cstat], ["OE", ref.oe]]) {
    for (const [name, set] of Object.entries(sets)) {
      const rows = measure === "cstat" ? crows(set.data) : orows(set.data);
      for (const f of set.fits_default || []) {
        const v = PM.valmeta(measure, rows, { scale: measure === "cstat" ? cScale(f.model) : oScale(f.model), method: f.method, test: f.test, level: f.level, asMetamisc: true });
        checkFit(v, f, `default ${measure} ${name} ${f.model} ${f.method}`, measure === "cstat" && hasSd(set), 2e-3, "metaforDefault"); n++;
      }
    }
  }
  assert.equal(n, 15 * 8 + 16 * 8);
});

test("c-statistic implied by the SD of the linear predictor: the integral itself", () => {
  const s = ref.sd_lp_integral;
  s.sd.forEach((sd, i) => {
    assert.ok(Math.abs(PM.cFromSdLP(sd) - s.tight[i]) < 5e-15, `sd ${sd}: page ${PM.cFromSdLP(sd)}, R (rel.tol 1e-13) ${s.tight[i]}`);
    assert.ok(Math.abs(s.metamisc[i] - s.tight[i]) < 1e-9);                // metamisc: default integrate() tolerance
  });
  assert.ok(Math.abs(PM.cFromSdLP(0) - 0.5) < 1e-15);
});

test("largest differences from R stay inside the stated bounds", () => {
  assert.ok(worst.study <= 1e-11 && worst.sdlp <= 1e-6 && worst.moment <= 1e-10 && worst.iter <= 1e-8 && worst.metaforDefault <= 2e-3, JSON.stringify(worst));
  console.log("largest scaled differences from R:", JSON.stringify(worst));
});
