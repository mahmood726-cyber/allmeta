'use strict';
// runIVMetaAnalysis (summary-data Mendelian randomisation helper) against the standard estimators.
// Before this test the function (a) weighted the MR-Egger regression by (betaX / seBetaY)^2 instead of
// 1 / seBetaY^2, (b) took the weighted median as the first ratio past half the weight, without the
// interpolation of Bowden 2016, and (c) called pleiotropy by |intercept| > 0.1, a rule that depends on the
// units of the outcome. The IVW p-value already used the stable tail (pinned below against the fault of
// MendelianRandomization::mr_egger, register row MR-10: 2 * (1 - pnorm(z)) is exactly 0 from about z = 8.3).
// Reference values: the HTA engine (MendelianRandomizationMA), which is pinned to R on 48 data sets
// (hub/shared/tests/unit/hta-frontier-mr-r-validation.test.mjs): fixed-effect IVW, lm(by ~ bx, weights =
// 1 / byse^2) with t on n - 2 df, MendelianRandomization::weighted.median with weights (bx / byse)^2.
//   node dev/tests/iv_mr_estimators.test.cjs [path/to/ipd-meta-pro.html]
const path = require('node:path');
const { loadPage } = require('./p60_page_loader.cjs');
const pageFile = process.argv[2] || path.join(__dirname, '..', '..', 'ipd-meta-pro.html');
const { run } = loadPage(pageFile);
let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log((ok ? 'PASS ' : 'FAIL ') + name + '  [' + detail + ']'); };
const near = (name, a, b, tol) => check(name, Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), a + ' vs ' + b);

const bx = [0.21, -0.12, 0.3, 0.08, -0.17, 0.25, 0.11, 0.19, 0.28, 0.14];
const by = [0.07, -0.03, 0.12, 0.01, -0.05, 0.1, 0.02, 0.08, 0.09, 0.06];
const byse = [0.02, 0.025, 0.03, 0.015, 0.02, 0.022, 0.03, 0.018, 0.025, 0.02];
const rows = (f) => JSON.stringify(bx.map((b, i) => Object.assign({ study: 'v' + i, betaX: b, betaY: by[i], seBetaY: byse[i] }, f ? f(i) : {})));
const call = (json) => run('runIVMetaAnalysis(' + json + ')');

const r = call(rows());
near('IVW estimate', r.IVW.estimate, 0.3536714198463549, 1e-12);
near('IVW SE (fixed effect)', r.IVW.se, 0.036216177589506106, 1e-12);
near('IVW p', r.IVW.pValue / 1.582282807489446e-22, 1, 1e-8);
near('MR-Egger slope', r.MREgger.slope, 0.46610664058864104, 1e-10);
near('MR-Egger intercept', r.MREgger.intercept, -0.02224224943876628, 1e-10);
near('MR-Egger slope SE', r.MREgger.slopeSE, 0.098621085697937, 1e-10);
near('MR-Egger intercept SE', r.MREgger.interceptSE, 0.018146407893785042, 1e-10);
near('MR-Egger intercept p (t, n - 2 df)', r.MREgger.interceptPValue, 0.2551635739198199, 1e-9);
near('MR-Egger slope p', r.MREgger.slopePValue, 0.0014901339813848402, 1e-9);
near('weighted median (interpolated)', r.weightedMedian, 0.3735816395093111, 1e-12);
check('pleiotropy wording comes from the test', /No evidence of directional pleiotropy \(intercept p = 0\.26\)/.test(r.MREgger.pleiotropyTest), r.MREgger.pleiotropyTest);

// Allele coding must not matter: flip every variant, and flip half of them.
for (const [label, f] of [['all alleles flipped', () => -1], ['half flipped', i => (i % 2 ? -1 : 1)]]) {
  const q = call(JSON.stringify(bx.map((b, i) => ({ betaX: f(i) * b, betaY: f(i) * by[i], seBetaY: byse[i] }))));
  near(label + ': IVW', q.IVW.estimate, r.IVW.estimate, 1e-12);
  near(label + ': Egger slope', q.MREgger.slope, r.MREgger.slope, 1e-10);
  near(label + ': Egger intercept', q.MREgger.intercept, r.MREgger.intercept, 1e-10);
  near(label + ': weighted median', q.weightedMedian, r.weightedMedian, 1e-12);
}

// Units: outcome in other units scales the estimates and leaves the pleiotropy call alone.
for (const s of [1e-3, 1e3]) {
  const q = call(JSON.stringify(bx.map((b, i) => ({ betaX: b, betaY: s * by[i], seBetaY: s * byse[i] }))));
  near('outcome x' + s + ': intercept scales', q.MREgger.intercept / s, r.MREgger.intercept, 1e-9);
  near('outcome x' + s + ': intercept p unchanged', q.MREgger.interceptPValue, r.MREgger.interceptPValue, 1e-9);
  check('outcome x' + s + ': same pleiotropy call', q.MREgger.pleiotropyTest === r.MREgger.pleiotropyTest, q.MREgger.pleiotropyTest);
}

// A strong signal: the p-value is small, not exactly 0 (R: 2 * pnorm(-z)).
{
  const q = call(JSON.stringify(bx.map((b, i) => ({ betaX: b, betaY: 1.2 * b, seBetaY: byse[i] }))));
  const z = q.IVW.estimate / q.IVW.se;
  check('z = ' + z.toFixed(1) + ': IVW p is not 0', z > 20 && q.IVW.pValue > 0 && q.IVW.pValue < 1e-50, 'p ' + q.IVW.pValue);
}

// Missing values are refused, not counted.
for (const bad of ['{"betaX":null,"betaY":0.1,"seBetaY":0.02}', '{"betaX":0.1,"betaY":0.1}', '{"betaX":0,"betaY":0.1,"seBetaY":0.02}', '{"betaX":0.1,"betaY":0.1,"seBetaY":0}']) {
  const json = rows().slice(0, -1) + ',' + bad + ']';
  const msg = run('(function(){ try { runIVMetaAnalysis(' + json + '); return "no error"; } catch (e) { return e.message; } })()');
  check('refuses ' + bad, /row 11/.test(msg), msg);
}

// Two variants: IVW and the median are given, Egger is not estimable (no NaN text).
{
  const q = call(JSON.stringify(bx.slice(0, 2).map((b, i) => ({ betaX: b, betaY: by[i], seBetaY: byse[i] }))));
  check('2 variants: Egger not estimable', /Not estimable/.test(q.MREgger.pleiotropyTest) && Number.isFinite(q.IVW.estimate) && Number.isFinite(q.weightedMedian), q.MREgger.pleiotropyTest);
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
