// Comparison of the engine with the committed R oracle (tests/fixtures/oracle.json), per VALIDATION_PROTOCOL.md s4-5.
// runComparison(engine, opts) -> { checks: [{ case, ref, qty, pass, app, ref_value, tol, cls }], summary }
"use strict";
const path = require("node:path");
const fs = require("node:fs");

const ORACLE = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle.json"), "utf8"));
const TOL = { ind: { b1: 1e-5, b0: 1e-5, rho: 1e-5, ll: 1e-6, prof: 1e-4, se_rel: 1e-3 },
              par: { b1: 1e-3, rho: 1e-3, se_rel: 2e-2, ll: 1e-3 } };

function rows(c) { return c.map((r, i) => ({ label: "S" + (i + 1), events_T: r[0], n_T: r[1], events_C: r[2], n_C: r[3] })); }
const isNum = (x) => typeof x === "number" && isFinite(x);

// An R fit counts as "clean" when it returned without error, warning or convergence flag.
function cleanAod(a) { return a && !a.error && (!a.warnings || a.warnings.length === 0) && a.code === 0 && isNum(a.b1); }
function cleanTmb(t) { return t && !t.error && (!t.warnings || t.warnings.length === 0) && t.convergence === 0 && t.pdHess === true && isNum(t.b1); }

function runComparison(E, opts) {
  opts = opts || {};
  const only = opts.cases ? new Set(opts.cases) : null;
  const checks = [], fits = {};
  const add = (c, ref, qty, app, rv, tol, pass, cls) => checks.push({ case: c, ref, qty, app, ref_value: rv, tol, pass, cls: pass ? null : cls });
  for (const [name, o] of Object.entries(ORACLE.fits)) {
    if (only && !only.has(name)) continue;
    const f = E.fit(rows(ORACLE.cases[name]));
    fits[name] = f;
    const I = o.ind;
    if (!f.ok) { add(name, "IND", "fit", f.error, "fit", null, false, "app defect"); continue; }
    const absChk = (qty, a, r, tol, ref, cls) => add(name, ref, qty, a, r, tol, isNum(a) && isNum(r) && Math.abs(a - r) <= tol, cls);
    absChk("b1", f.theta, I.b1, TOL.ind.b1, "IND", "app defect");
    absChk("b0", f.b0, I.b0, TOL.ind.b0, "IND", "app defect");
    absChk("rho", f.rho, I.rho, TOL.ind.rho, "IND", "app defect");
    add(name, "IND", "loglik", f.loglik, I.ll, TOL.ind.ll, f.loglik >= I.ll - 1e-8 && Math.abs(f.loglik - I.ll) <= TOL.ind.ll, "app defect");
    add(name, "IND", "se_b1", f.se_theta, I.se_b1, TOL.ind.se_rel, Math.abs(f.se_theta / I.se_b1 - 1) <= TOL.ind.se_rel, "app defect");
    if (opts.profile !== false) {
      const bnd = (a, r) => (r === null || !isFinite(r)) ? (!isFinite(a) && (r === null || Math.sign(a) === Math.sign(r))) : (isNum(a) && Math.abs(a - r) <= TOL.ind.prof);
      const lo = I.prof_lo === "-Inf" ? -Infinity : I.prof_lo, hi = I.prof_hi === "Inf" ? Infinity : I.prof_hi;
      add(name, "IND", "profile_lo", f.profile.lo, lo, TOL.ind.prof, bnd(f.profile.lo, lo === null ? -Infinity : lo), "app defect");
      add(name, "IND", "profile_hi", f.profile.hi, hi, TOL.ind.prof, bnd(f.profile.hi, hi === null ? Infinity : hi), "app defect");
    }
    if (opts.parity === false) continue;
    for (const [ref, R, clean] of [["aod", o.aod, cleanAod(o.aod)], ["glmmTMB", o.tmb, cleanTmb(o.tmb)]]) {
      if (!clean) continue; // not a parity check: recorded as an R limitation candidate by the beats-R tests
      // Protocol s5: a parity failure is an "R limitation" when R differs from IND beyond the parity tolerance on
      // that quantity while the app agrees with IND; otherwise it counts against the app.
      const appInd = (qty) => checks.some((c) => c.case === name && c.ref === "IND" && c.qty === qty && c.pass);
      const clsOf = (qty, rOffInd) => (rOffInd && appInd(qty)) ? "R limitation" : "app defect";
      const se_rOff = Math.abs(R.se_b1 / I.se_b1 - 1) > TOL.par.se_rel;
      absChk("b1", f.theta, R.b1, TOL.par.b1, ref, clsOf("b1", Math.abs(R.b1 - I.b1) > TOL.par.b1));
      absChk("rho", f.rho, R.rho, TOL.par.rho, ref, clsOf("rho", Math.abs(R.rho - I.rho) > TOL.par.rho));
      add(name, ref, "se_b1", f.se_theta, R.se_b1, TOL.par.se_rel, isNum(R.se_b1) && Math.abs(f.se_theta / R.se_b1 - 1) <= TOL.par.se_rel, clsOf("se_b1", !isNum(R.se_b1) || se_rOff));
      absChk("loglik", f.loglik, R.ll_ind, TOL.par.ll, ref, clsOf("loglik", Math.abs(R.ll_ind - I.ll) > TOL.par.ll));
    }
  }
  if (opts.refusals !== false) {
    for (const name of Object.keys(ORACLE.refusals)) {
      if (only && !only.has(name)) continue;
      const f = E.fit(rows(ORACLE.cases[name]));
      add(name, "spec", "refusal", f.ok ? "fitted" : f.error, "refuse", null, f.ok === false && typeof f.error === "string" && f.error.length > 10, "app defect");
    }
  }
  const n_pass = checks.filter((c) => c.pass).length;
  return { checks, fits, summary: { n_pass, n_checks: checks.length } };
}

module.exports = { ORACLE, TOL, rows, runComparison, cleanAod, cleanTmb };
