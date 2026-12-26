// multivariate-outcomes/tests/compare.cjs
// The pre-registered comparison (../VALIDATION_PROTOCOL.md, Sections 3-5) as a function of an engine object, so the
// parity tests and the planted-defect tests run exactly the same checks.
"use strict";
const path = require("path");
const fs = require("fs");

const ORACLE = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle.json"), "utf8"));

function median(a) { const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : 0.5 * (s[n / 2 - 1] + s[n / 2]); }
function medVar(d, j) { return median(d.studies.filter((s) => s.y[j] !== null).map((s) => s.S[j][j])); }

// Fit-level checks of an app fit against one R fit (metafor or mvmeta). Returns a list of check records.
function fitChecks(tag, d, app, R, opts) {
  const out = [];
  const add = (qty, j, a, r, tol, extra) => {
    const ok = Number.isFinite(a) && Number.isFinite(r) && Math.abs(a - r) <= tol;
    out.push(Object.assign({ id: `${tag}:${qty}${j === null ? "" : "[" + j + "]"}`, qty, app: a, r, tol, pass: ok }, extra || {}));
  };
  if (!R.ok) { out.push({ id: `${tag}:R-error`, qty: "R-error", pass: null, note: R.error }); return out; }
  if (!app.ok) { out.push({ id: `${tag}:app-fit`, qty: "app-fit", pass: false, note: app.error }); return out; }
  const p = d.outcomes.length;
  for (let j = 0; j < p; j++) {
    const se = R.se[j], sc = Math.sqrt(medVar(d, j));
    add("mu", j, app.mu[j], R.mu[j], 1e-3 * se + 1e-8);
    add("se", j, app.outcomes[j].se, R.se[j], 1e-3 * R.se[j]);
    const tauTol = 1e-3 * Math.max(R.tau[j], sc);
    add("tau", j, app.outcomes[j].tau, R.tau[j], tauTol);
    if (opts.ci) { add("ci_lb", j, app.outcomes[j].ci_lb, R.ci_lb[j], 1e-3 * se + 1e-8); add("ci_ub", j, app.outcomes[j].ci_ub, R.ci_ub[j], 1e-3 * se + 1e-8); }
    if (opts.derived) {
      const q = app.outcomes[j].pi_q, piTol = 1e-3 * se + 1e-8 + 2 * (Number.isFinite(q) ? q : 0) * tauTol;
      add("pi_lb", j, app.outcomes[j].pi_lb, R.pi_lb[j], piTol); add("pi_ub", j, app.outcomes[j].pi_ub, R.pi_ub[j], piTol);
      add("bos", j, app.outcomes[j].bos, R.bos[j], 0.5);
    }
  }
  for (let a = 0; a < p; a++) for (let b = a + 1; b < p; b++) {
    const thr = (j) => 1e-3 * Math.sqrt(medVar(d, j));
    const co = d.studies.some((s) => s.y[a] !== null && s.y[b] !== null);
    if (!co || !(R.tau[a] > thr(a)) || !(R.tau[b] > thr(b))) {
      out.push({ id: `${tag}:rho[${a},${b}]`, qty: "rho", pass: null, note: "not identified (protocol Section 4 rule); not scored",
        app_status: app.rhoStatus ? app.rhoStatus[a][b] : null, r: R.rho ? R.rho[a][b] : null });
      continue;
    }
    add("rho", `${a},${b}`, app.rho[a][b], R.rho[a][b], 5e-3);
  }
  if (opts.logLik) add("logLik", null, app.logLik, R.logLik, 1e-4);
  return out;
}

function runComparison(E) {
  const checks = [];
  const push = (arr, group, ref) => arr.forEach((c) => checks.push(Object.assign({ group, ref }, c)));
  for (const [id, d] of Object.entries(ORACLE.datasets)) {
    for (const m of ["REML", "ML"]) {
      const app = E.fit(d, { method: m });
      push(fitChecks(`${id}/${m}/metafor`, d, app, d.fits[m].metafor, { ci: true, derived: true, logLik: true }), "corpus", "metafor");
      push(fitChecks(`${id}/${m}/mvmeta`, d, app, d.fits[m].mvmeta, { ci: false, derived: false, logLik: m === "ML" }), "corpus", "mvmeta");
    }
  }
  // edge cases (controls): parity on identified quantities + designed refusals
  for (const [id, d] of Object.entries(ORACLE.edges)) {
    const app = E.fit(d, { method: "REML" });
    if (id === "E3") {
      const ok = !app.ok && app.refused === "outcome_k_lt_2" && /o3/.test(app.error) && /1 study/.test(app.error);
      checks.push({ group: "edge", ref: "design", id: "E3:refusal", qty: "refusal", pass: ok, note: app.error || "app returned a fit" });
      continue;
    }
    push(fitChecks(`${id}/REML/metafor`, d, app, d.fits.REML.metafor, { ci: true, derived: false, logLik: true }), "edge", "metafor");
    if (id === "E4") {
      checks.push({ group: "edge", ref: "design", id: "E4:rho13-not-identified", qty: "not-identified", pass: !!(app.ok && app.rho[0][2] === null && /no study reports both/.test(app.rhoStatus[0][2])) });
      const eig = app.ok ? app.eigenSigma : [NaN];
      checks.push({ group: "edge", ref: "design", id: "E4:Sigma-PSD", qty: "psd", pass: eig[eig.length - 1] >= -1e-12, app: eig[eig.length - 1] });
    }
  }
  // S1: sensitivity over a common within-study correlation (C4 data)
  const base = ORACLE.datasets.C4;
  const rows = base.studies.map((s) => ({ label: s.label, y: s.y, v: s.y.map((v, j) => (v === null ? null : s.S[j][j])), r: null }));
  for (const s of ORACLE.sensitivity) {
    const f = E.sensitivity(base.outcomes, rows, [s.rho], { method: "REML" })[0].fit;
    const R = s.metafor;
    for (let j = 0; j < base.outcomes.length; j++) {
      const ok1 = f.ok && Math.abs(f.mu[j] - R.mu[j]) <= 1e-3 * R.se[j] + 1e-8;
      const ok2 = f.ok && Math.abs(f.outcomes[j].se - R.se[j]) <= 1e-3 * R.se[j];
      checks.push({ group: "sensitivity", ref: "metafor", id: `S1/rho=${s.rho}:mu[${j}]`, qty: "mu", pass: ok1, app: f.ok ? f.mu[j] : null, r: R.mu[j] });
      checks.push({ group: "sensitivity", ref: "metafor", id: `S1/rho=${s.rho}:se[${j}]`, qty: "se", pass: ok2, app: f.ok ? f.outcomes[j].se : null, r: R.se[j] });
    }
  }
  // R1: Riley 2008 mode vs metamisc::riley (bivariate)
  for (const [id, R] of Object.entries(ORACLE.riley || {})) {
    const d = ORACLE.datasets[id];
    const sub = { outcomes: d.outcomes.slice(0, 2), studies: d.studies.map((s) => ({ label: s.label, y: s.y.slice(0, 2), S: [[s.S[0][0], 0], [0, s.S[1][1]]] })) };
    const f = E.fitRiley(sub);
    const rmu = [R.coef.beta1, R.coef.beta2];
    for (let j = 0; j < 2; j++) {
      const sc = Math.sqrt(medVar(sub, j));
      checks.push({ group: "riley", ref: "metamisc", id: `R1/${id}:mu[${j}]`, qty: "mu", pass: f.ok && Math.abs(f.outcomes[j].mu - rmu[j]) <= 1e-3 * R.se_beta[j] + 1e-8, app: f.ok ? f.outcomes[j].mu : null, r: rmu[j] });
      checks.push({ group: "riley", ref: "metamisc", id: `R1/${id}:psi[${j}]`, qty: "psi", pass: f.ok && Math.abs(f.outcomes[j].psi - R.psi[j]) <= 1e-3 * Math.max(R.psi[j], sc), app: f.ok ? f.outcomes[j].psi : null, r: R.psi[j] });
      const seOk = f.ok && Math.abs(f.outcomes[j].se - R.se_beta[j]) <= 1e-3 * R.se_beta[j];
      checks.push({ group: "riley", ref: "metamisc", id: `R1/${id}:se[${j}]`, qty: "se", pass: seOk, app: f.ok ? f.outcomes[j].se : null, r: R.se_beta[j],
        cls: seOk ? undefined : "specification ambiguity",
        note: seOk ? undefined : "metamisc takes SEs from the inverse numerical Hessian of the REML criterion over (beta, psi, rhoT) jointly; the app reports the GLS variance (sum A_i' V_i^-1 A_i)^-1 at the estimate, as rma.mv and mvmeta do" });
    }
    checks.push({ group: "riley", ref: "metamisc", id: `R1/${id}:rho`, qty: "rho", pass: f.ok && Math.abs(f.R[0][1] - R.rho) <= 5e-3, app: f.ok ? f.R[0][1] : null, r: R.rho });
  }
  return checks;
}

function summarise(checks) {
  const by = {};
  for (const c of checks) {
    const key = `${c.group}/${c.ref}`;
    by[key] = by[key] || { pass: 0, fail: 0, unscored: 0 };
    if (c.pass === true) by[key].pass++; else if (c.pass === false) by[key].fail++; else by[key].unscored++;
  }
  return by;
}

module.exports = { ORACLE, runComparison, summarise, fitChecks };
