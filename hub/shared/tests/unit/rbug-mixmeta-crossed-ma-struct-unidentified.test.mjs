// crossed-ma, panel "Covariance structure between levels" (crossed-ma/struct.js): a parameter that the data
// cannot inform must not be printed as an estimate (mixmeta 1.2.2 register row 14: REML returned its starting
// value, "converged", with no warning).
//  1. One row in every outer level, CS / AR / CAR: the correlation is not in the likelihood. The page printed
//     rho = 0.5 (its first starting value) with an empty note, a profile interval of -1 to 1, counted it as a
//     parameter (3) and gave AIC 8.265507. metafor 4.8-0 (webR, R 4.5.1) fixes rho at 0 with a warning:
//     parms 2, AIC 6.265507, BIC 6.157328, logLik -1.132754, the same as ID on these data.
//  2. All rows in one outer level, CS, common mean, REML: only tau2 * (1 - rho) is identified. The page printed
//     tau2 0.0954, rho 0.271, SE of the mean 0.1902, "converged", with no note; the restricted log-likelihood is
//     the same (-1.1327537490) all along that ridge.
//  3. All rows in one outer level, one mean for every level (the panel's default), REML: the likelihood does not
//     depend on any covariance parameter. The page printed tau2 0.0654 and rho 0.5 (start values) with no note,
//     for ID, CS, AR and CAR.
// Decision of 24 Dec 2026: the page keeps matching metafor by default and never refuses a fit that metafor
// returns and main returned. So in 2 and 3 the numbers are main's, unchanged, and the result carries
// `unidentified`; the panel shows a warning and marks the affected numbers with a dagger.
// metafor 4.8-0 (webR, R 4.5.1), run on 24 Dec 2026 from 7 starting values (tau2.init / rho.init):
//   case 2: tau2 0.0632 to 0.639, rho -0.101 to 0.891, SE 0.063 to 0.761, mean 0.40524261 and logLik
//           -1.132753749 every time, parms 3, AIC 8.265507498.
//   case 3 (CS): tau2 0.0207 (default start), then its own start values back (0.05/0.1, 0.5/-0.05, 1/0.7 ...),
//           SE of the first mean 0.155 to 1.002, means and logLik -15.9702870504 the same, parms 5, AIC 41.9405741;
//           ID: tau2 0.0207, 0.05, 0.5, 1.0, parms 4, AIC 39.9405741; AR and CAR as CS.
// AIC after change 1 against metafor (default start) on the PR example and three own single-row sets, 6
// structures x REML/ML x both mean models: 96 fits, parameter count equal and AIC and BIC equal to 2e-5 in all.
// The file ...-unidentified.main.json holds what origin/main (4a5d07e55) returns for the named cases and for
// design(1..360) below; the tests compare against it, so "numbers equal main" is checked, not assumed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const S = require("../../../../crossed-ma/struct.js");
const y = [0.1, 0.4, 0.2, 0.9, 0.3, 0.5, 0.7, 0.15], v = [0.01, 0.01, 0.012, 0.01, 0.02, 0.02, 0.015, 0.011];
const single = { yi: y, vi: v, inner: ["1", "2", "1", "2", "1", "2", "1", "2"], outer: y.map((_, i) => "o" + i) };
const oneOuter = { yi: y, vi: v, inner: ["1", "2", "3", "4", "5", "6", "7", "8"], outer: y.map(() => "a") };
const repeat = { ...oneOuter, inner: ["1", "2", "1", "2", "3", "3", "1", "2"] };
const MAIN = JSON.parse(readFileSync(new URL("./rbug-mixmeta-crossed-ma-struct-unidentified.main.json", import.meta.url), "utf8"));
const K = require("../../../../crossed-ma/page-kit.js");
// same numbers as main: exact for everything main returned (JSON stores NaN and Infinity as null)
function sameAsMain(f, ref, what) {
  for (const k of ["logLik", "tau2", "rho", "beta", "se", "parms", "AIC", "converged"]) assert.deepEqual(f[k], ref[k], `${what}: ${k} differs from main`);
  for (const k of ["BIC", "lower", "upper", "pval", "G"]) if (ref[k] !== undefined) assert.deepEqual(f[k], ref[k], `${what}: ${k} differs from main`);
  if (ref.ci) f.params.forEach((_, ix) => { const c = f.profileInterval(ix); [c.lower, c.upper].forEach((x, e) => assert.equal(Number.isFinite(x) ? x : null, ref.ci[ix][e], `${what}: profile limit differs from main`)); });
}
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

for (const struct of ["CS", "AR", "CAR"]) {
  test(`${struct}, one row per outer level: rho is fixed at 0 and said to be, as metafor (parms 2, AIC 6.265507)`, () => {
    const f = S.fit({ ...single, struct });
    const rho = f.params.find(p => p.kind === "rho");
    assert.equal(rho.estimate, 0, "not the starting value 0.5");
    assert.match(rho.note, /fixed at 0/);
    assert.equal(f.parms, 2);
    near(f.logLik, -1.132754, 5e-7, "logLik"); near(f.AIC, 6.265507, 5e-7, "AIC"); near(f.BIC, 6.157328, 5e-7, "BIC");
    near(f.tau2[0], 0.06953523, 5e-7, "tau2");
    const ci = f.profileInterval(f.params.indexOf(rho));
    assert.ok(Number.isNaN(ci.lower) && Number.isNaN(ci.upper), "no interval for a parameter that is not estimated");
    // the off-diagonal of the reported covariance matrix is not tau2 * 0.5
    assert.equal(f.G[0][1], 0);
  });
}

test("with one row per outer level CS, AR, CAR and ID are the same model: same logLik, AIC and BIC", () => {
  const id = S.fit({ ...single, struct: "ID" });
  for (const struct of ["CS", "AR", "CAR"]) {
    const f = S.fit({ ...single, struct });
    near(f.logLik, id.logLik, 1e-9, struct + " logLik"); near(f.AIC, id.AIC, 1e-9, struct + " AIC"); near(f.BIC, id.BIC, 1e-9, struct + " BIC");
    near(f.se[0], id.se[0], 1e-9, struct + " SE");
  }
});

test("HCS and HAR with one row per outer level keep metafor's count (parms 3, AIC 8.156279)", () => {
  for (const struct of ["HCS", "HAR"]) { const f = S.fit({ ...single, struct }); assert.equal(f.parms, 3); near(f.AIC, 8.156279, 5e-7, struct); }
});

test("CS, one outer level, common mean: the restricted likelihood is flat along tau2 * (1 - rho) = constant", () => {
  const c = 0.0695352085369919, ll = [0, 0.3, 0.6, 0.9, 0.99].map(rho => S.logLikAt({ ...oneOuter, struct: "CS" }, [c / (1 - rho)], [rho]).logLik);
  ll.forEach(x => near(x, ll[0], 1e-9, "ridge"));
});

test("CS, one outer level, common mean, REML: main's numbers are returned (no refusal) with a warning that names tau2 and rho", () => {
  for (const [key, input] of [["oneOuter CS REML intercept", { ...oneOuter, struct: "CS" }], ["oneOuter CS REML intercept rhoW", { ...oneOuter, struct: "CS", rhoW: 0.5 }], ["repeat CS REML intercept", { ...repeat, struct: "CS" }]]) {
    const f = S.fit(input);
    sameAsMain(f, MAIN.named[key], key);
    assert.ok(f.unidentified, key + ": warning attached");
    assert.deepEqual(f.unidentified.params, ["tau2", "rho"]);
    assert.equal(f.unidentified.seAffected, true); assert.equal(f.unidentified.meansAffected, false); assert.equal(f.unidentified.metaforChecked, true);
    assert.match(f.unidentified.message, /cannot be told apart from these data/);
    assert.match(f.unidentified.message, /only the product tau2 x \(1 - rho\) is determined/);
    assert.match(f.unidentified.message, /depends on the starting value/);
    assert.match(f.unidentified.message, /metafor \(4\.8-0\)[\s\S]*a different split each time with the same log-likelihood/);
    assert.match(f.unidentified.message, /standard errors, intervals and p-values do, so those are not determined/);
    assert.ok(f.params.every(pm => pm.unidentified === true));
  }
  // the pinned numbers themselves (main's): AIC equals metafor's 8.265507498 (3 parameters)
  const f = S.fit({ ...oneOuter, struct: "CS" });
  near(f.tau2[0], 0.0953571, 5e-8, "tau2"); near(f.rho[0], 0.2707915, 5e-8, "rho"); near(f.se[0], 0.1902034, 5e-8, "SE");
  assert.equal(f.parms, 3); near(f.AIC, 8.265507498, 5e-9, "AIC"); near(f.logLik, -1.13275374896, 1e-10, "logLik");
  // what the warning says is true: other starts give other splits, the same log-likelihood and mean, another SE
  const seen = [[0.2, 0.1], [0.3, 0.5], [0.9, 0.85], [0.26, -0.05]].map(st => S.fit({ ...oneOuter, struct: "CS", start: st }));
  seen.forEach(g => { near(g.logLik, f.logLik, 1e-9, "same logLik"); near(g.beta[0], f.beta[0], 1e-8, "same mean"); near(g.tau2[0] * (1 - g.rho[0]), f.tau2[0] * (1 - f.rho[0]), 1e-7, "same tau2 * (1 - rho)"); assert.ok(g.unidentified); });
  const ses = seen.map(g => g.se[0]);
  assert.ok(Math.max(...ses) / Math.min(...ses) > 2, "the SE of the mean depends on the start: " + ses.join(", "));
  // ID on the same rows is identified and has no warning
  const id = S.fit({ ...oneOuter, struct: "ID" });
  near(id.logLik, -1.1327537490, 1e-9, "ID is identified on the same rows"); near(id.se[0], 0.10176, 5e-6, "SE"); assert.equal(id.unidentified, null);
  // ML sees the common shift: no warning (main's answer there is flagged by other means)
  assert.equal(S.fit({ ...oneOuter, struct: "CS", method: "ML" }).unidentified, null);
});

test("one outer level, one mean for every level, REML: ID, CS, AR, CAR keep main's numbers and carry the warning; AIC equals metafor", () => {
  const aic = { ID: 39.9405741, CS: 41.9405741, AR: 41.9405741, CAR: 41.9405741 }, parms = { ID: 4, CS: 5, AR: 5, CAR: 5 };
  for (const struct of ["ID", "CS", "AR", "CAR"]) {
    const f = S.fit({ ...repeat, struct, fixed: "levels" });
    sameAsMain(f, MAIN.named[`repeat ${struct} REML levels`], struct);
    near(f.tau2[0], 0.0653839, 5e-8, "tau2 is the page's start value, as on main"); if (struct !== "ID") assert.equal(f.rho[0], 0.5);
    near(f.logLik, -15.9702870504, 1e-9, "logLik (metafor the same)"); assert.equal(f.parms, parms[struct]); near(f.AIC, aic[struct], 5e-8, "AIC (metafor the same)");
    assert.ok(f.unidentified, struct + ": warning attached");
    assert.deepEqual(f.unidentified.params, struct === "ID" ? ["tau2"] : ["tau2", "rho"]);
    assert.equal(f.unidentified.all, true); assert.equal(f.unidentified.seAffected, true); assert.equal(f.unidentified.meansAffected, false);
    assert.match(f.unidentified.message, /one mean for every level/);
    assert.match(f.unidentified.message, /does not depend on .* at all/);
    assert.match(f.unidentified.message, /metafor \(4\.8-0\)/);
    // true: any other value gives the same log-likelihood and means, and other standard errors
    for (const [t2, r] of [[0.001, 0], [0.02, 0.1], [0.5, 0.9], [5, 0.3]]) near(S.logLikAt({ ...repeat, struct, fixed: "levels" }, [t2], struct === "ID" ? [] : [r]).logLik, f.logLik, 1e-9, "flat");
    const g = S.fit({ ...repeat, struct, fixed: "levels", start: struct === "ID" ? [0.5] : [0.5, 0.2] });
    near(g.logLik, f.logLik, 1e-9, "same logLik from another start"); g.beta.forEach((b, i) => near(b, f.beta[i], 1e-9, "same means"));
    assert.ok(g.se[0] > 2 * f.se[0], "another SE from another start");
  }
  // structures whose variances metafor (and the page) hold at 0 here have nothing left to warn about
  for (const struct of ["HCS", "DIAG", "HAR", "UN"]) { const f = S.fit({ ...repeat, struct, fixed: "levels" }); sameAsMain(f, MAIN.named[`repeat ${struct} REML levels`], struct); assert.equal(f.unidentified, null, struct); }
  // ML on the same input is identified
  for (const struct of ["ID", "CS", "AR", "CAR"]) assert.equal(S.fit({ ...repeat, struct, fixed: "levels", method: "ML" }).unidentified, null, struct + " ML");
});

test("identified fits are unchanged and carry no warning: CS with two rows per outer level; AR with one outer level", () => {
  const two = { yi: y, vi: v, inner: single.inner, outer: ["a", "a", "b", "b", "c", "c", "d", "d"] };
  const cs = S.fit({ ...two, struct: "CS" });
  near(cs.logLik, -0.5462946726308306, 1e-10, "CS logLik"); assert.equal(cs.parms, 3); assert.equal(cs.params.find(p => p.kind === "rho").note, ""); assert.equal(cs.unidentified, null);
  const ar = S.fit({ ...oneOuter, struct: "AR" });
  near(ar.logLik, -0.75897614, 5e-8, "AR logLik"); assert.equal(ar.converged, true); assert.equal(ar.unidentified, null);
  for (const struct of ["CS", "AR", "CAR", "ID", "HCS", "HAR"]) assert.equal(S.fit({ ...single, struct }).unidentified, null, "one row per outer level, " + struct + ": rho is fixed, nothing else to warn about");
});

// ---- random battery: numbers equal main; the warning appears exactly on the fits a dense calculation calls flat ----
function rng(seed) { let s = seed >>> 0; const u = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = () => { let a = 0; while (a === 0) a = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * u()); }; return { u, n }; }
const STRUCTS = ["ID", "CS", "HCS", "DIAG", "AR", "HAR", "CAR"];
function design(seed) {
  const R = rng(seed), n = 3 + Math.floor(R.u() * 10), m = 2 + Math.floor(R.u() * 3), pick = R.u(), nb = pick < 0.3 ? 1 : pick < 0.45 ? n : 1 + Math.floor(R.u() * Math.min(n, 5));
  const levs = ["1", "2", "4", "7"].slice(0, m), d = { yi: [], vi: [], inner: [], outer: [] };
  for (let i = 0; i < n; i++) { const v = 0.005 + 0.04 * R.u(); d.vi.push(v); d.inner.push(levs[R.u() < 0.5 ? i % m : Math.floor(R.u() * m)]); d.outer.push(nb === n ? "s" + i : "s" + Math.floor(R.u() * nb)); d.yi.push(0.3 + 0.14 * R.n() + Math.sqrt(v) * R.n()); }
  d.struct = STRUCTS[Math.floor(R.u() * STRUCTS.length)]; d.method = R.u() < 0.6 ? "REML" : "ML"; d.fixed = R.u() < 0.5 ? "levels" : "intercept";
  return d;
}
// Independent of the engine: the n x n matrices H D(theta) H written out in full at a point of the parameter
// space, differentiated numerically; the fit is flat when their Jacobian has fewer independent rows than
// there are free parameters. (The engine uses block-wise trace formulas and analytic derivatives.)
function denseFlat(d, levels, fixedIdx) {
  const n = d.yi.length, m = levels.length, idx = d.inner.map(s => levels.indexOf(s)), times = levels.map(Number), st = d.struct;
  const X = d.fixed === "levels" ? idx.map(a => levels.map((_, l) => (l === a ? 1 : 0))) : idx.map(() => [1]), p = X[0].length;
  const A = [], inv = [];
  for (let a = 0; a < p; a++) { A.push([]); inv.push([]); for (let b = 0; b < p; b++) { let s = 0; for (let i = 0; i < n; i++) s += X[i][a] * X[i][b]; A[a].push(s); inv[a].push(a === b ? 1 : 0); } }
  for (let c = 0; c < p; c++) { let pv = c; for (let i = c; i < p; i++) if (Math.abs(A[i][c]) > Math.abs(A[pv][c])) pv = i; [A[c], A[pv]] = [A[pv], A[c]]; [inv[c], inv[pv]] = [inv[pv], inv[c]]; const dv = A[c][c];
    for (let j = 0; j < p; j++) { A[c][j] /= dv; inv[c][j] /= dv; } for (let i = 0; i < p; i++) if (i !== c) { const f = A[i][c]; for (let j = 0; j < p; j++) { A[i][j] -= f * A[c][j]; inv[i][j] -= f * inv[c][j]; } } }
  const H = []; for (let i = 0; i < n; i++) { H.push([]); for (let j = 0; j < n; j++) { let s = 0; if (d.method === "REML") for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) s += X[i][a] * inv[a][b] * X[j][b]; H[i].push((i === j ? 1 : 0) - s); } }
  const het = st === "HCS" || st === "HAR", q = st === "ID" ? 1 : st === "DIAG" ? m : het ? m + 1 : 2;
  const th0 = []; for (let k = 0; k < q; k++) th0.push(het ? (k < m ? 0.7 + 0.21 * k : 0.43) : st === "DIAG" ? 0.7 + 0.21 * k : k === 0 ? 0.83 : 0.43);
  fixedIdx.forEach(k => { th0[k] = 0; });
  const g = (th, i, j) => st === "ID" ? (i === j ? th[0] : 0) : st === "DIAG" ? (i === j ? th[i] : 0) : st === "CS" ? (i === j ? th[0] : th[0] * th[1]) : st === "AR" ? th[0] * Math.pow(th[1], Math.abs(i - j))
    : st === "CAR" ? th[0] * Math.pow(th[1], Math.abs(times[i] - times[j])) : st === "HCS" ? (i === j ? th[i] * th[i] : th[i] * th[j] * th[m]) : th[i] * th[j] * Math.pow(th[m], Math.abs(i - j));
  const HDH = th => { const D = []; for (let i = 0; i < n; i++) { D.push([]); for (let j = 0; j < n; j++) D[i].push(d.outer[i] === d.outer[j] ? g(th, idx[i], idx[j]) : 0); }
    const HD = H.map(r => D[0].map((_, j) => { let s = 0; for (let k = 0; k < n; k++) s += r[k] * D[k][j]; return s; })), out = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { let s = 0; for (let k = 0; k < n; k++) s += HD[i][k] * H[k][j]; out.push(s); } return out; };
  const J = []; for (let k = 0; k < q; k++) { if (fixedIdx.includes(k)) continue; const a = th0.slice(), b = th0.slice(); a[k] += 1e-5; b[k] -= 1e-5; const da = HDH(a), db = HDH(b); J.push(da.map((x, i) => (x - db[i]) / 2e-5)); }
  let rank = 0; const nc = n * n;
  for (let c = 0; c < nc && rank < J.length; c++) { let pv = rank; for (let i = rank; i < J.length; i++) if (Math.abs(J[i][c]) > Math.abs(J[pv][c])) pv = i; if (Math.abs(J[pv][c]) <= 1e-7) continue; [J[rank], J[pv]] = [J[pv], J[rank]];
    for (let i = rank + 1; i < J.length; i++) { const f = J[i][c] / J[rank][c]; for (let j = c; j < nc; j++) J[i][j] -= f * J[rank][j]; } rank++; }
  return rank < J.length;
}

test("random battery (360 designs): every fit main returned is returned with the same numbers; warning exactly where the likelihood is flat", () => {
  let fits = 0, same = 0, changedA = 0, warned = 0, clean = 0, alreadyNoted = 0, restarted = 0, newFits = 0, errors = 0;
  for (let seed = 1; seed <= 360; seed++) {
    const d = design(seed), ref = MAIN.fits[seed]; let f = null, err = null;
    try { f = S.fit(d); } catch (e) { err = e; }
    if (ref.error) { if (f) { newFits++; assert.match(ref.error, /^Too few rows/, `seed ${seed}: only the row-count rule may newly allow a fit`); } else errors++; continue; }
    assert.ok(f, `seed ${seed}: main returned a fit, so must this (${err && err.message})`);
    fits++;
    // change 1 of this PR (rho fixed at 0, as metafor) is the only allowed difference from main
    const singleRows = new Set(d.outer).size === d.yi.length && ["CS", "AR", "CAR"].includes(d.struct);
    if (singleRows) { changedA++; assert.equal(f.rho[0], 0); assert.equal(f.parms, ref.parms - 1); near(f.logLik, ref.logLik, 1e-9 * (1 + Math.abs(ref.logLik)), "same logLik"); near(f.AIC, ref.AIC - 2, 1e-8 * (1 + Math.abs(ref.AIC)), "AIC lower by 2"); }
    else { sameAsMain(f, ref, "seed " + seed); same++; }
    const levels = ["1", "2", "4", "7"].filter(l => d.inner.includes(l)), fixedIdx = f.params.filter(pm => /held at 0|fixed at 0/.test(pm.note)).map(pm => pm.index);
    const flat = denseFlat(d, levels, fixedIdx), noted = f.params.some(pm => /not identified|not estimable/.test(pm.note));
    if (flat && !f.unidentified) { assert.ok(noted, `seed ${seed}: flat, so a warning or an existing "not identified" note is needed`); alreadyNoted++; continue; }
    assert.equal(!!f.unidentified, flat, `seed ${seed} (${d.struct}, ${d.method}, ${d.fixed}): warning ${f.unidentified ? "shown" : "missing"}, dense calculation says ${flat ? "flat" : "identified"}`);
    if (!f.unidentified) { clean++; assert.ok(f.params.every(pm => !pm.unidentified)); continue; }
    warned++;
    // direct evidence: a second start ends at other values with the same log-likelihood
    const pm = f.params[f.unidentified.indices[0]], th = f.theta.slice();
    th[pm.index] = pm.kind === "rho" ? (th[pm.index] > 0.2 ? -0.1 : 0.6) : th[pm.index] * 3 + 0.2;
    let g = null; try { g = S.fit({ ...d, start: th }); } catch (e) { /* that start is not a valid covariance */ }
    if (g) { restarted++; near(g.logLik, f.logLik, 1e-7 * (1 + Math.abs(f.logLik)), `seed ${seed}: same logLik from another start`); assert.ok(Math.abs(g.theta[pm.index] - f.theta[pm.index]) > 1e-3, `seed ${seed}: other values`); }
  }
  assert.equal(fits, 336); assert.ok(clean >= 200, "identified fits without a warning: " + clean); assert.ok(warned >= 30, "flat fits with a warning: " + warned); assert.ok(restarted >= warned - 3);
  assert.equal(fits, same + changedA); assert.equal(clean + warned + alreadyNoted, fits);
});

// ---- the panel (the real render / run / csv / R-script code, DOM stubbed) ----
const panel = readFileSync(new URL("../../../../crossed-ma/struct-panel.js", import.meta.url), "utf8");
const renderSrc = panel.slice(panel.indexOf("  function meansPlot("), panel.indexOf("  function rName("));
const scriptSrc = panel.slice(panel.indexOf("  function rName("), panel.indexOf("  function csv("));
const actions = panel.slice(panel.indexOf("  function csv("), panel.indexOf('  $("almst-run").addEventListener'));
const EX = JSON.parse(panel.match(/\/\*EXAMPLES\*\/(\{.*?\})\/\*END-EXAMPLES/s)[1]);
function panelRun(d, struct, { method = "REML", fixed = "levels", compare = false } = {}) {
  const input = { ...d, struct, method, fixed, innerName: "kind", outerName: "study", test: "z", level: 0.95 };
  const elements = {}, status = {};
  const $ = (id) => elements[id] ||= { checked: id === "almst-compare" ? compare : id === "almst-profile", classList: { remove() {} } };
  const context = vm.createContext({ K, G: S, $, window: {}, last: null, ORDER: ["UN", "CS", "HCS", "ID", "DIAG", "AR", "HAR", "CAR"], SPATIAL: [],
    readInputs: () => ({ input: { ...input }, issues: [], notes: [] }),
    setStatus: (kind, text) => Object.assign(status, { kind, text }), clearOut: (message) => assert.fail(message) });
  vm.runInContext(renderSrc + scriptSrc + actions + "\nrun();", context);
  return { ...context.window.__almStruct, status, html: $("almst-out").innerHTML, csv: vm.runInContext("csv()", context), r: vm.runInContext("rScript(last.input, last.fit)", context) };
}
const cells = (html, id) => { const t = html.slice(html.indexOf(`id="${id}"`)); return t.slice(0, t.indexOf("</table>")).replace(/<[^>]+>/g, "|"); };

test("panel, CS with one outer level: the fit is shown with a red warning, daggers on what depends on the start, and nothing deleted", () => {
  const p = panelRun(oneOuter, "CS", { fixed: "intercept" });
  assert.equal(p.status.kind, "warn"); assert.match(p.status.text, /^Fitted, but τ², ρ are not identified by these data/);
  assert.match(p.html, /<div class="msg err" id="almst-unidentified" role="alert"><p><strong>Warning: parameters are not identified by these data\.<\/strong>/);
  assert.match(p.html, /cannot be told apart from these data/); assert.match(p.html, /depends on the starting value/); assert.match(p.html, /every number that depends on the starting value is marked † below/);
  const coef = cells(p.html, "almst-coef"), par = cells(p.html, "almst-params");
  assert.match(coef, /\|0\.4052\|\|0\.1902 †\|/, "the mean is not marked (it does not change); its SE is"); assert.match(coef, /0\.03245 to 0\.7780 †/);
  assert.match(p.html, /id="almst-coef-unidentified"/);
  assert.match(par, /variance τ² \(not identified\)\|+0\.09536 †/); assert.match(par, /correlation ρ \(not identified\)\|+0\.2708 †/); assert.match(par, /not estimable †/);
  assert.match(p.html, /3 parameters \(2 of them not identified †, counted as R's metafor counts them\); AIC 8\.26551/);
  assert.match(p.csv, /warning,NOT IDENTIFIED: tau2; rho/); assert.match(p.csv, /variance,tau2,0\.0953571/, "the number is still in the CSV");
  assert.match(p.r, /# WARNING: NOT IDENTIFIED \(tau2; rho\)/);
});

test("panel, one mean for every level with one outer level: warning for ID, CS, AR, CAR; the comparison table marks those rows", () => {
  for (const struct of ["ID", "CS", "AR", "CAR"]) {
    const p = panelRun(repeat, struct);
    assert.match(p.html, /id="almst-unidentified"/, struct); assert.equal(p.status.kind, "warn");
    assert.match(cells(p.html, "almst-params"), /variance τ² \(not identified\)\|+0\.06538 †/);
    if (struct !== "ID") assert.match(cells(p.html, "almst-params"), /correlation ρ \(not identified\)\|+0\.5000 †\|+not estimable † \(computed: \S+ \(bound\) to 1\.000 \(bound\)\)/);
    assert.match(cells(p.html, "almst-coef"), /\|0\.2933\|+0\.2634 †/);
  }
  const p = panelRun(repeat, "CS", { compare: true }), cmp = cells(p.html, "almst-compare-table");
  for (const struct of ["CS", "ID", "AR", "CAR"]) assert.match(cmp, new RegExp(`\\|${struct}( \\(shown above\\))? \\(† τ²(, ρ)? not identified by these data\\)`), struct);
  assert.match(cmp, /\|DIAG\|/); assert.match(p.html, /id="almst-compare-unidentified"/);
});

test("panel, identified fits: no warning element, no dagger, status ok (the built-in examples and the single-row input)", () => {
  const rowsOf = (e) => { const L = e.text.split("\n").map(l => l.split(",")), h = L[0], col = (nm) => L.slice(1).map(r => r[h.indexOf(nm)]); return { yi: col("yi").map(Number), vi: col("vi").map(Number), inner: col(e.inner), outer: col(e.outer) }; };
  for (const k of Object.keys(EX)) { const p = panelRun(rowsOf(EX[k]), EX[k].struct); assert.doesNotMatch(p.html, /unidentified|†|not identified by these data/, k); assert.equal(p.status.kind, "ok", k); assert.equal(p.status.text, "Fitted for the current input."); assert.doesNotMatch(p.csv, /NOT IDENTIFIED/); assert.doesNotMatch(p.r, /NOT IDENTIFIED/); }
  const p = panelRun(single, "CS", { fixed: "intercept", compare: true });
  assert.doesNotMatch(p.html, /unidentified|†/); assert.match(p.html, /2 parameters; AIC 6\.26551/);
});
