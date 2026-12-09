// Comparison of the RoBMA-PSMA engine with the committed R reference fixture, with the tolerances registered in
// robma/VALIDATION_PROTOCOL.md. Shared by the parity, beats-R and planted-defect tests and by psma-report.cjs.
"use strict";
const fs = require("node:fs"), path = require("node:path");
const FIXTURE = path.join(__dirname, "fixtures", "oracle-psma.json");
const TOL = { logML: 0.01, postProb: 0.005, logBf: 0.02, mu: 0.005, mlLogLik: 1e-6, mlEst: 1e-3, mlDelta: 1e-2 };

function loadFixture() { return JSON.parse(fs.readFileSync(FIXTURE, "utf8")); }
function asArray(x) { return x == null ? [] : Array.isArray(x) ? x : [x]; }

// Bayesian checks for one dataset: 36 log ML + 36 posterior probabilities + 3 inclusion log BFs + 2 means = 77.
function bayesChecks(E, D, opts) {
  const r = E.psma(D.yi, D.sei, opts || {}), ref = D.ensemble, checks = [], coverage = [];
  if (r.models.length !== ref.models.length) throw new Error(D.name + ": model count " + r.models.length + " vs " + ref.models.length);
  r.models.forEach((m, j) => {
    const R = ref.models[j];
    if (R.effect !== m.effect || R.hetero !== m.hetero || R.bias !== m.bias) throw new Error(D.name + ": model order differs at " + j);
    const id = `e${m.effect}h${m.hetero}:${m.bias}`, d = Math.abs(m.logML - R.logML);
    checks.push({ dataset: D.name, what: "logML " + id, app: m.logML, ref: R.logML, diff: d, tol: TOL.logML, pass: d <= TOL.logML, refErr: R.cubRelErr });
    checks.push({ dataset: D.name, what: "postProb " + id, app: m.postProb, ref: R.postProb, diff: Math.abs(m.postProb - R.postProb), tol: TOL.postProb, pass: Math.abs(m.postProb - R.postProb) <= TOL.postProb });
    coverage.push({ dataset: D.name, model: id, appLogML: m.logML, refLogML: R.logML, diff: d, appErr: m.err, refErr: R.cubRelErr, covered: d <= m.err + 1e-6 });
  });
  for (const x of ["effect", "hetero", "bias"]) {
    const d = Math.abs(r.inclusion[x].logBf - ref.logBf[x]);
    checks.push({ dataset: D.name, what: "logBf " + x, app: r.inclusion[x].logBf, ref: ref.logBf[x], diff: d, tol: TOL.logBf, pass: d <= TOL.logBf });
  }
  for (const [x, a, b] of [["muMA", r.muMA, ref.muMA], ["muCond", r.muCond, ref.muCond]]) {
    const d = Math.abs(a - b);
    checks.push({ dataset: D.name, what: x, app: a, ref: b, diff: d, tol: TOL.mu, pass: d <= TOL.mu });
  }
  return { result: r, checks, coverage };
}

// ML step-function checks against metafor::selmodel.
function mlChecks(E, D) {
  const checks = [];
  asArray(D.ml).forEach((R, i) => {
    const wf = E.WEIGHT_FUNCTIONS[i];
    if (wf.id !== R.id) throw new Error("weight-function order differs");
    const counts = asArray(R.counts), app = E.stepML(D.yi, D.sei, wf), tag = `${D.name} ${wf.id}`;
    if (counts.some(c => c === 0)) {
      checks.push({ dataset: D.name, what: `ML ${wf.id} refuses (empty interval)`, pass: app.refused === true, app: app.refused ? "refused" : "estimate", ref: R.error ? "error: " + R.error : "estimate", refWarnings: asArray(R.warnings) });
      return;
    }
    if (R.error) {                       // nothing to compare with: class "R limitation", reported, not counted as an app check
      checks.push({ dataset: D.name, what: `ML ${wf.id}: metafor error`, pass: false, cls: "R limitation", ref: R.error,
        app: app.refused ? "refused: " + app.reason : `mu ${app.mu} tau2 ${app.tau2} delta ${app.delta} logLik ${app.logLik} converged ${app.converged}` });
      return;
    }
    const delta = asArray(R.delta), llAt = E.logLikWF(D.yi, D.sei, wf, R.mu, R.tau2, delta);
    checks.push({ dataset: D.name, what: `ML ${wf.id} logLik at metafor MLE`, app: llAt, ref: R.logLik, diff: Math.abs(llAt - R.logLik), tol: TOL.mlLogLik, pass: Math.abs(llAt - R.logLik) <= TOL.mlLogLik });
    if (app.refused) { checks.push({ dataset: D.name, what: `ML ${wf.id} fit`, pass: false, app: "refused: " + app.reason }); return; }
    checks.push({ dataset: D.name, what: `ML ${wf.id} max logLik >= metafor`, app: app.logLik, ref: R.logLik, diff: R.logLik - app.logLik, pass: app.logLik >= R.logLik - TOL.mlLogLik });
    // The app's fit has a strictly higher likelihood than metafor's (same likelihood, checked above): metafor stopped
    // at a local maximum, so differing estimates are an R limitation, reported and not scored (multi-start, Codex #800).
    const localR = app.logLik > R.logLik + 1e-6 && Math.abs(llAt - R.logLik) <= TOL.mlLogLik;
    const est = (c) => (localR && !c.pass ? Object.assign(c, { cls: "R local maximum", note: `app logLik ${app.logLik} > metafor ${R.logLik}` }) : c);
    const push0 = checks.push.bind(checks);
    const pushEst = (c) => push0(est(c));
    pushEst({ dataset: D.name, what: `ML ${wf.id} mu`, app: app.mu, ref: R.mu, diff: Math.abs(app.mu - R.mu), tol: TOL.mlEst, pass: Math.abs(app.mu - R.mu) <= TOL.mlEst });
    pushEst({ dataset: D.name, what: `ML ${wf.id} tau2`, app: app.tau2, ref: R.tau2, diff: Math.abs(app.tau2 - R.tau2), tol: TOL.mlEst, pass: Math.abs(app.tau2 - R.tau2) <= TOL.mlEst });
    for (let j = 1; j < delta.length; j++) {
      const rel = Math.abs(app.delta[j] - delta[j]) / Math.max(Math.abs(delta[j]), 1e-12);
      pushEst({ dataset: D.name, what: `ML ${wf.id} weight ${j + 1}`, app: app.delta[j], ref: delta[j], diff: rel, tol: TOL.mlDelta, pass: rel <= TOL.mlDelta });
    }
  });
  return checks;
}

module.exports = { FIXTURE, TOL, loadFixture, bayesChecks, mlChecks, asArray };
