// Pairwiseai (TruthCert-PairwisePro bundle): the engine's own functions against the stored metafor run
// pairwiseai-r-validation.json (written by pairwiseai-r-validation.R: R 4.6.0, metafor 5.2.1, dat.bcg and arm-level inputs).
// This replaces the claim table in Pairwiseai/METAFOR_COMPARISON.md as the evidence of agreement with R.
//
// The engine script is cut out of Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html and run in a vm with
// shared/upper-tail.js and shared/ma-core.js first, as the page loads them (same loader as tests/bias_harness.cjs).
// PW_FILE points the test at another copy of the bundle (used to run it on a branch).
//
// Result classes (nothing is tuned to hide a difference):
//   AGREE    asserted at the stated tolerance.
//   DISAGREE page and R give different numbers. Registered with { todo } so that the run prints them and stays green;
//            (none now; the SMD small-sample factor, Peto Q/I2, Begg, fail-safe N, Cook/rstudent/dffits, meta-regression and RD
//            with a zero cell were fixed). Remove `todo` when fixed.
// PW_PRINT=1 prints every compared number.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../..');
const FILE = process.env.PW_FILE || path.join(REPO, 'Pairwiseai', 'TruthCert-PairwisePro-v1.0-bundle.html');
const R = JSON.parse(fs.readFileSync(path.join(HERE, 'pairwiseai-r-validation.json'), 'utf8'));

const noop = () => {};
const el = () => ({ textContent: '', value: '', innerHTML: '', style: {}, dataset: {}, checked: false,
  classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, addEventListener: noop,
  querySelector: () => null, querySelectorAll: () => [], appendChild: noop, setAttribute: noop, getAttribute: () => null });
const sb = { console: { log: noop, warn: noop, info: noop, error: noop, debug: noop }, Math, Number, Array, Object, JSON, Date, Error,
  TypeError, RangeError, Infinity, NaN, isNaN, isFinite, parseInt, parseFloat, Map, Set, WeakMap, Promise, Symbol, Float64Array, Uint32Array, Uint8Array,
  setTimeout: noop, setInterval: noop, clearTimeout: noop, clearInterval: noop,
  document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], createElement: el, body: el(), head: el(),
    documentElement: el(), addEventListener: noop, readyState: 'loading' },
  navigator: { userAgent: 'Node.js', clipboard: {} }, location: { hash: '', search: '', href: '' },
  history: { pushState: noop, replaceState: noop }, localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  sessionStorage: { getItem: () => null, setItem: noop }, addEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop }),
  requestAnimationFrame: noop, getComputedStyle: () => ({ getPropertyValue: () => '' }), Blob: function () {}, URL: { createObjectURL: () => '' },
  URLSearchParams, Intl: globalThis.Intl, TextEncoder, TextDecoder, MutationObserver: function () { return { observe: noop, disconnect: noop }; } };
sb.window = sb; sb.self = sb; sb.globalThis = sb;
const ctx = vm.createContext(sb);
for (const f of ['upper-tail.js', 'ma-core.js']) vm.runInContext(fs.readFileSync(path.join(REPO, 'shared', f), 'utf8'), ctx, { filename: f });
const html = fs.readFileSync(FILE, 'utf8');
for (const m of html.matchAll(/<script src="\.\.\/shared\/([a-z0-9-]+\.js)"><\/script>/g))
  if (!['upper-tail.js', 'ma-core.js'].includes(m[1])) vm.runInContext(fs.readFileSync(path.join(REPO, 'shared', m[1]), 'utf8'), ctx, { filename: m[1] });
const engines = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(s => s.includes('function estimateTau2_REML('));
assert.equal(engines.length, 1, 'one engine script expected');
vm.runInContext(engines[0], ctx, { filename: path.basename(FILE) });
const g = n => vm.runInContext(n, ctx);

const { yi, vi } = R.bcg, sei = vi.map(Math.sqrt), k = yi.length;
const arms = yi.map((_, i) => ({ a: R.bcg.tpos[i], b: R.bcg.tneg[i], c: R.bcg.cpos[i], d: R.bcg.cneg[i],
  events1: R.bcg.tpos[i], n1: R.bcg.tpos[i] + R.bcg.tneg[i], events2: R.bcg.cpos[i], n2: R.bcg.cpos[i] + R.bcg.cneg[i] }));
const rows = [];
function cmp(label, page, ref, tol) {
  const ok = typeof page === 'number' && Number.isFinite(page) && Math.abs(page - ref) <= tol * Math.max(1, Math.abs(ref));
  rows.push({ label, page, ref, tol, ok });
  return { ok, msg: `${label}: page ${page}, R ${ref} (tolerance ${tol})` };
}
const agree = (label, page, ref, tol) => { const r = cmp(label, page, ref, tol); assert.ok(r.ok, r.msg); };
// A disagreement is registered as a todo test: it runs, prints, and does not fail the suite; if it starts to agree it says so.
const disagree = (name, fn) => test(name, { todo: 'page and R differ; see PAIRWISEAI_R_FINDINGS' }, fn);

// ---- pooling: every estimator the claim table lists, then the pooled estimate and the Knapp-Hartung (adhoc) interval ----
for (const m of ['DL', 'REML', 'ML', 'HS', 'HSk', 'SJ', 'HE', 'EB', 'PM']) {
  // metafor's own PM stops short of the Paule-Mandel root (0.318094 against 0.318068); 'EB' is the same estimator and is converged
  const e = R.estimators[m === 'PM' ? 'EB' : m];
  test(`pooling ${m}: tau2, estimate, SE, CI, p, HKSJ vs metafor${m === 'PM' ? ' (EB column; see header)' : ''}`, () => {
    const t = g('estimateTau2')(yi, vi, m).tau2;
    agree(`tau2 ${m}`, t, e.tau2, 1e-6);
    const pe = g('calculatePooledEstimate')(yi, vi, t);
    agree(`theta ${m}`, pe.theta, e.b, 1e-6); agree(`se ${m}`, pe.se, e.se, 1e-6);
    agree(`ci_lower ${m}`, pe.ci_lower, e.ci_lb, 1e-6); agree(`ci_upper ${m}`, pe.ci_upper, e.ci_ub, 1e-6);
    agree(`p ${m}`, pe.p_value, e.pval, 1e-6);
    const hk = g('calculateHKSJ')(yi, vi, pe.theta, t);
    agree(`hksj se ${m}`, hk.se_hksj, e.adhoc_se, 1e-6);
    agree(`hksj lower ${m}`, hk.ci_lower, e.adhoc_ci[0], 1e-6); agree(`hksj upper ${m}`, hk.ci_upper, e.adhoc_ci[1], 1e-6);
  });
}
test('heterogeneity: Q, I2, H2 and the Q-profile CI of tau2 and I2 vs metafor confint', () => {
  const h = g('calculateHeterogeneity')(yi, vi, R.estimators.DL.tau2), e = R.estimators.DL;
  agree('Q', h.Q, e.QE, 1e-9); agree('I2', h.I2_q, e.I2, 1e-9); agree('H2', h.H2, e.H2, 1e-9);
  // confint matrix is stored column-major: [estimate x4 | ci.lb x4 | ci.ub x4], rows tau2, tau, I2, H2
  const c = R.confint.DL;
  agree('tau2 CI lower', h.I2_ci.tau2_lower, c[4], 1e-4); agree('tau2 CI upper', h.I2_ci.tau2_upper, c[8], 1e-4);   // metafor solves to ~1e-5
  agree('I2 CI lower', h.I2_ci.lower, c[6], 1e-4); agree('I2 CI upper', h.I2_ci.upper, c[10], 1e-4);
});
// ---- fixed-effect families on the counts ----
test('Mantel-Haenszel OR and RR vs rma.mh', () => {
  const o = g('mantelHaenszel')(arms, 'OR'), r = g('mantelHaenszel')(arms, 'RR');
  agree('MH OR', o.estimate, R.mh.OR.exp, 1e-9); agree('MH OR se(log)', o.se, R.mh.OR.se, 1e-9);
  agree('MH RR', r.estimate, R.mh.RR.exp, 1e-9); agree('MH RR se(log)', r.se, R.mh.RR.se, 1e-9);
});
test('Peto OR and its standard error vs rma.peto', () => {
  const p = g('petoMethod')(arms);
  agree('Peto OR', p.estimate, R.peto.exp, 1e-9); agree('Peto se(log)', p.se, R.peto.se, 1e-9);
});
test('Peto heterogeneity Q and I2 vs rma.peto', () => {
  const p = g('petoMethod')(arms);
  agree('Peto Q', p.heterogeneity.Q, R.peto.QE, 1e-6); agree('Peto I2', p.heterogeneity.I2, R.peto.I2, 1e-6);
});
// ---- publication bias ----
test('Egger regression test vs regtest(model = "lm")', () => {
  const e = g('eggersTest')(yi, sei, null, 'continuous');
  agree('Egger t', e.t_statistic, R.bias.egger_lm.t, 1e-9); agree('Egger p', e.p_value, R.bias.egger_lm.p, 1e-9);
});
test('Begg rank test vs ranktest (standardised effects, Kendall tau-b, exact p)', () => {
  const b = g('beggTest')(yi, sei);
  agree('Begg tau', b.tau, R.bias.begg.tau, 1e-6); agree('Begg p', b.p, R.bias.begg.p, 1e-6);
});
test('fail-safe N (Rosenthal one-sided, Orwin half-mean target) vs fsn', () => {
  const f = g('failsafeN')(yi, vi);
  agree('fsn Rosenthal', f.rosenthal, R.bias.fsn_rosenthal, 0); agree('fsn Orwin', f.orwin, R.bias.fsn_orwin, 0);
});
// ---- influence ----
test('leave-one-out (REML) estimate and tau2 vs leave1out', () => {
  const l = g('leaveOneOut')(yi, vi, null, 'REML').loo_results;
  l.forEach((x, i) => { agree(`loo effect ${i + 1}`, x.effect, R.influence.loo_b[i], 1e-6); agree(`loo tau2 ${i + 1}`, x.tau2, R.influence.loo_tau2[i], 1e-6); });
});
test('Cook distance with method = "fixed": hat and the fixed-tau2 Cook distance (the earlier definition, still available)', () => {
  const c = g('cookDistance')(yi, vi, R.influence.tau2_used, 'fixed').results;
  c.forEach((x, i) => { agree(`hat ${i + 1}`, x.leverage, R.influence.hat[i], 1e-3); agree(`cookD fixed tau2 ${i + 1}`, x.cookD, R.influence_fixedtau2.cook[i], 1e-3); });   // the page rounds to 4 digits
});
test('Cook distance vs influence()$cook.d (tau2 re-estimated in each leave-one-out fit, as metafor)', () => {
  const c = g('cookDistance')(yi, vi, R.influence.tau2_used).results;
  c.forEach((x, i) => agree(`cookD ${i + 1}`, x.cookD, R.influence.cook[i], 1e-3));
});
test('studentised deleted residual, dffits and dfbetas vs influence()', () => {
  const c = g('cookDistance')(yi, vi, R.influence.tau2_used).results;
  c.forEach((x, i) => { agree(`rstudent ${i + 1}`, x.residual, R.influence.rstudent[i], 1e-3); agree(`dffits ${i + 1}`, x.dffits, R.influence.dffits[i], 1e-3); agree(`dfbs ${i + 1}`, x.dfbetas, R.influence.dfbs[i], 1e-3); });
});
// ---- cumulative and meta-regression ----
test('cumulative meta-analysis by year (DL) vs rma() on each prefix', () => {
  const c = g('cumulativeMetaAnalysis')(yi, vi, R.bcg.year, yi.map((_, i) => 'S' + (i + 1)), 'DL').cumulative;
  assert.equal(c.length, k);
  c.forEach((x, i) => { agree(`cumul theta ${i + 1}`, x.theta, R.cumul_DL.estimate[i], 1e-6); agree(`cumul se ${i + 1}`, x.se, R.cumul_DL.se[i], 1e-6); agree(`cumul tau2 ${i + 1}`, x.tau2, R.cumul_DL.tau2[i], 1e-6); });
});
test('metaRegression(REML) vs rma(yi, vi, mods, method = "REML"): slope, intercept, residual tau2, QE', () => {
  // metafor stops its REML Fisher scoring about 7e-6 short of the root on ablat (the page's tau2 has the higher restricted log-likelihood), so tau2 is compared to 1e-5
  for (const mod of ['year', 'ablat']) {
    const r = g('metaRegression')(yi, vi, R.bcg[mod], mod, 'REML'), v = R.metareg[mod].REML;
    agree(`${mod} slope`, r.slope, v.slope, 1e-6); agree(`${mod} intercept`, r.intercept, v.intercept, 1e-5);
    agree(`${mod} residual tau2`, r.tau2_residual, v.tau2, 1e-5); agree(`${mod} QE`, r.Q_E, v.QE, 1e-6);
  }
});
test('metaRegression(DL) vs rma(yi, vi, mods, method = "DL")', () => {
  for (const mod of ['year', 'ablat']) {
    const r = g('metaRegression')(yi, vi, R.bcg[mod], mod, 'DL'), v = R.metareg[mod].DL;
    agree(`${mod} DL slope`, r.slope, v.slope, 1e-6); agree(`${mod} DL intercept`, r.intercept, v.intercept, 1e-6); agree(`${mod} DL tau2`, r.tau2_residual, v.tau2, 1e-6);
  }
});
// Fixture from metafor 4.8-0 (see robma-bench-a-fix-pairwise-metareg-residual.test.mjs, which checks app.js on the same data).
// SJ, HE, HS, HSk, EB and PMM used to take tau2 from the model without the covariate here (SJ, data A: a different tau2).
const MR = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'fixtures', 'pairwise-metareg-metafor.json'), 'utf8'));
const MRSE = [0.1107, 0.331, 0.1674, 0.2329, 0.2247, 0.22, 0.1438, 0.1972, 0.3571, 0.1271, 0.2139, 0.1537];
const MRD = { A: { y: [2.4988, 2.0391, 1.5289, 1.2281, 1.0838, 1.8012, 1.988, 2.1084, 2.4532, 2.0091, 1.5269, 1.4854], x: [6.447, 6.709, 5.493, 4.519, 4.2, 4.167, 5.975, 4.974, 4.557, 5.501, 3.883, 4.838] },
  B: { y: [.1, -.4, .8, .3, .9, -.2, .5, 1.3, .05, .6, -.5, .7], x: [1200, 340, 560, 90, 4100, 770, 230, 150, 980, 60, 410, 2000] } };
for (const name of ['A', 'B']) for (const m of Object.keys(MR[name])) {
  test(`metaRegression, data ${name}, ${m}: residual tau2, coefficients, QE, I2 and R2 equal metafor`, () => {
    const r = g('metaRegression')(MRD[name].y, MRSE.map(q => q * q), MRD[name].x, 'x', m), v = MR[name][m], tol = m === 'EB' ? 2e-5 : 1e-7;   // metafor's EB scoring stops short of the root its PM reaches
    assert.equal(r.tau2_method, m); assert.equal(r.tau2_note, null);
    agree('residual tau2', r.tau2_residual, v.tau2, tol); agree('intercept', r.intercept, v.b0, tol); assert.ok(Math.abs(r.slope / v.b1 - 1) < tol, `slope: page ${r.slope}, R ${v.b1}`);
    agree('QE', r.Q_E, v.QE, tol * 100); agree('I2', r.I2_residual, v.I2, tol * 1000); agree('R2', r.R2, v.R2, 1e-2);
  });
}
// metafor 4.8-0 (control = list(threshold = 1e-9, ...)): variances far below the spread of the outcomes. The search for tau2 stopped at
// 1e10 times the largest variance, so ML, REML, EB, PM and PMM gave 0.
const TINY = { REML: 3999.99999999, ML: 2399.99999999, DL: 3999.99999999, HE: 3999.99999999, HS: 2399.99999999, HSk: 3999.99999999, SJ: 3999.99999999, PM: 3999.99999999, PMM: 5071.90720879, EB: 3999.99999999 };
test('metaRegression: tau2 is found when the variances are tiny beside the spread of the outcomes (metafor)', () => {
  for (const [m, tau2] of Object.entries(TINY)) for (const c of [1, 1e-4]) {
    const r = g('metaRegression')([0, 100, 0, 100, 0].map(q => q * c), Array(5).fill(1e-8 * c * c), [0, 1, 2, 3, 4], 'x', m);
    assert.ok(Math.abs(r.tau2_residual / (tau2 * c * c) - 1) < 1e-8, `${m} x ${c}: page ${r.tau2_residual}, R ${tau2 * c * c}`);
    agree('intercept', r.intercept / c, 40, 1e-8); agree('slope', r.slope / c, 0, 1e-8);
  }
});
test('metaRegression: an estimator without a version for a covariate uses REML and says so', () => {
  const d = MRD.A, v = MRSE.map(q => q * q), a = g('metaRegression')(d.y, v, d.x, 'x', 'DL2'), b = g('metaRegression')(d.y, v, d.x, 'x', 'REML');
  assert.equal(a.tau2_residual, b.tau2_residual); assert.equal(a.tau2_method, 'REML'); assert.match(a.tau2_note, /DL2/);
});
// ---- effect sizes from arm-level inputs ----
test('effect sizes OR, RR, RD, SMD, MD vs escalc', () => {
  const a = R.escalc.arms, c = R.escalc.cont;
  a.ai.forEach((_, i) => {
    for (const [m, fn] of [['OR', 'calculateLogOR'], ['RR', 'calculateLogRR'], ['RD', 'calculateRD']]) {
      if (m === 'RD' && a.ai[i] === 0) continue;   // zero cell: see the RD test below
      const o = g(fn)(a.ai[i], a.bi[i], a.ci[i], a.di[i]);
      agree(`${m} yi row ${i + 1}`, o.yi, R.escalc.res[m].yi[i], 1e-9); agree(`${m} vi row ${i + 1}`, o.vi, R.escalc.res[m].vi[i], 1e-9);
    }
  });
  c.m1.forEach((_, i) => {
    const o = g('calculateMD')(c.m1[i], c.sd1[i], c.n1[i], c.m2[i], c.sd2[i], c.n2[i]);
    agree(`MD yi row ${i + 1}`, o.yi, R.escalc.res.MD.yi[i], 1e-9); agree(`MD vi row ${i + 1}`, o.vi, R.escalc.res.MD.vi[i], 1e-9);
    const s = g('calculateSMD')(c.m1[i], c.sd1[i], c.n1[i], c.m2[i], c.sd2[i], c.n2[i]);   // Hedges g; compared to 1e-9 in the next test
    agree(`SMD yi row ${i + 1} (to 1e-3)`, s.yi, R.escalc.res.SMD.yi[i], 1e-3); agree(`SMD vi row ${i + 1} (to 1e-3)`, s.vi, R.escalc.res.SMD.vi[i], 1e-3);
  });
});
test('SMD (Hedges g) vs escalc(measure = "SMD") to 1e-9: exact gamma-function small-sample factor', () => {
  const c = R.escalc.cont;
  c.m1.forEach((_, i) => { const s = g('calculateSMD')(c.m1[i], c.sd1[i], c.n1[i], c.m2[i], c.sd2[i], c.n2[i]);
    agree(`SMD yi row ${i + 1}`, s.yi, R.escalc.res.SMD.yi[i], 1e-9); agree(`SMD vi row ${i + 1}`, s.vi, R.escalc.res.SMD.vi[i], 1e-9); });
});
test('risk difference with a zero cell vs escalc(measure = "RD") (default add = 0.5, to = "only0")', () => {
  const a = R.escalc.arms, i = a.ai.indexOf(0), o = g('calculateRD')(a.ai[i], a.bi[i], a.ci[i], a.di[i]);
  agree('RD yi, zero cell', o.yi, R.escalc.res.RD.yi[i], 1e-9); agree('RD vi, zero cell', o.vi, R.escalc.res.RD.vi[i], 1e-9);
});
test('every row compared is printed on request', () => {
  if (process.env.PW_PRINT) for (const r of rows) console.log(`${r.ok ? 'ok  ' : 'DIFF'} ${r.label}: page ${r.page}, R ${r.ref}`);
  assert.ok(rows.length > 100);
});
