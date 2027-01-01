// Pins for faults found in the R package ratesci 1.1.1 (CRAN), on the pages that do the same kind of calculation:
//   mh-peto (random-effects lines, person-time panel), proportion-ma (per-study exact limits, single rates).
// In ratesci 1.1.1:
//   - tdasci(contrast = "RR") silently drops the random-effects interval when every study has equal event counts
//     in the two arms (0.88 to 1.45 shown where one more event gives 0.05 to 20.3);
//   - tau^2 for fixed (Mantel-Haenszel or user) weights changes when all weights are multiplied by a constant;
//   - scaspci(x = c(1, 5, 10), n = 10, distrib = "poi") gives the first study's upper limit to every study;
//   - rateci(0, 1e5) and rateci(5, 3e5) stop with an error;
//   - user weights are matched to the wrong study after an empty study has been removed;
//   - moverpairci/moverci lose the interval, or return NaN, with zero cells.
// Expected numbers: metafor 4.8-0 (escalc + rma) and base R qbeta/qgamma in R 4.5.1, not the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { read } from './p09-proportion-harness.mjs';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
globalThis.AlmMhRandom = require('../../../../mh-peto/random-effects.js');
const RE = globalThis.AlmMhRandom;
const PT = require('../../../../mh-peto/person-time.js');
const SA = require('../../../../proportion-ma/single-arm.js');

const near = (a, b, msg, tol = 1e-7) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: got ${a}, expected ${b}`);
const nearRel = (a, b, msg, tol = 1e-8) => assert.ok(Math.abs(a / b - 1) <= tol, `${msg}: got ${a}, expected ${b}`);

const X = [10, 20, 30, 12], N1 = [20, 100, 60, 100], N2 = [40, 40, 200, 30];

test('equal event counts in both arms keep the random-effects interval (person-time, IRR)', () => {
  const rows = X.map((x, i) => ({ e1: x, t1: N1[i], e2: x, t2: N2[i] }));
  const hk = PT.fit(rows, { sm: 'IRR', tau: 'DL', ci: 'HK' });
  assert.equal(hk.ci, 'HK');
  near(hk.tau2, 1.48372375929967, 'tau2');
  near(hk.random.te, -0.0483951329668859, 'mu');
  near(hk.random.lower, -1.9394214011038, 'lower');
  near(hk.random.upper, 1.84263113517003, 'upper');
  const z = PT.fit(rows, { sm: 'IRR', tau: 'DL', ci: 'classic' });
  near(z.random.lower, -1.29391278184943, 'classic lower');
  near(z.random.upper, 1.19712251591566, 'classic upper');
});

test('equal event counts in both arms keep the random-effects interval (risk ratio)', () => {
  const rows = X.map((x, i) => ({ e1: x, n1: N1[i], e2: x, n2: N2[i] }));
  const r = RE.fit(rows, { sm: 'RR', method: 'PM', ci: 'HK' });
  near(r.tau2, 1.31935410781093, 'tau2');
  near(r.te, -0.04719612435084, 'mu');
  near(r.lower, -1.9353620283983, 'lower');
  near(r.upper, 1.84096977969662, 'upper');
});

test('two studies: prediction interval is ordered and matches the t(1) formula, not a point at the boundary', () => {
  const r = PT.fit([{ e1: 15, t1: 160, e2: 9, t2: 160 }, { e1: 12, t1: 160, e2: 1, t2: 160 }], { sm: 'IRR', tau: 'DL' });
  near(r.random.te, 1.26850484318806, 'mu');
  near(r.random.seClassic, 0.960022068146477, 'se');
  near(r.tau2, 1.3179423930945, 'tau2');
  near(r.predict.lower, -17.7466383880133, 'PI lower');
  near(r.predict.upper, 20.2836480743895, 'PI upper');
});

test('person-time unit: tau2, estimate and prediction interval of the rate ratio do not change', () => {
  const base = PT.fit(X.map((x, i) => ({ e1: x + i, t1: N1[i], e2: x, t2: N2[i] })), { sm: 'IRR', tau: 'DL' });
  for (const s of [1e-3, 365.25, 1e5]) {
    const r = PT.fit(X.map((x, i) => ({ e1: x + i, t1: N1[i] * s, e2: x, t2: N2[i] * s })), { sm: 'IRR', tau: 'DL' });
    near(r.tau2, base.tau2, 'tau2 at ' + s);
    near(r.common.te, base.common.te, 'MH at ' + s);
    near(r.predict.upper, base.predict.upper, 'PI at ' + s);
  }
});

test('a study left out in the middle does not shift the other studies\' weights', () => {
  const mk = (e1, t1, e2, t2, label) => ({ e1, t1, e2, t2, label });
  const all = [mk(5, 50, 9, 50, 'A'), mk(0, 40, 0, 40, 'empty'), mk(20, 60, 10, 60, 'B'), mk(30, 70, 28, 70, 'C')];
  for (const [sm, method] of [['IRR', 'MH'], ['IRD', 'MH'], ['IRR', 'Inverse']]) {
    const a = PT.fit(all, { sm, method, tau: 'DL', dropDoubleZero: true });
    const b = PT.fit(all.filter(r => r.label !== 'empty'), { sm, method, tau: 'DL' });
    near(a.common.te, b.common.te, sm + ' common');
    near(a.random.te, b.random.te, sm + ' random');
    for (const s of b.studies) near(a.studies.find(x => x.label === s.label).wCommonPct, s.wCommonPct, sm + ' weight ' + s.label);
    assert.ok(Number.isNaN(a.studies[1].wCommonPct));
  }
});

test('exact Poisson limits: every study with the same person-time gets its own upper limit', () => {
  const st = SA.studyEffects([1, 5, 10].map(events => ({ events, time: 10 })), 'IR', { studyCi: 'Poisson' });
  const lo = [0.00253178079842899, 0.162348639011842, 0.479538869613243], hi = [0.55716433909389, 1.16683320793227, 1.83903560420178];
  st.forEach((s, i) => { nearRel(s.lower, lo[i], 'lower ' + i); nearRel(s.upper, hi[i], 'upper ' + i); });
});

test('exact limits exist for very rare events: Poisson 0 in 1e5 and 5 in 1e6', () => {
  const st = SA.studyEffects([{ events: 0, time: 1e5 }, { events: 5, time: 1e6 }], 'IR', { studyCi: 'Poisson' });
  assert.equal(st[0].lower, 0);
  nearRel(st[0].upper, 3.68887945411394e-05, '0/1e5 upper');
  nearRel(st[1].lower, 1.62348639011842e-06, '5/1e6 lower');
  nearRel(st[1].upper, 1.16683320793227e-05, '5/1e6 upper');
});

test('exact limits exist for very rare events: Clopper-Pearson on the proportion page', () => {
  const html = read('proportion-ma/index.html');
  const from = html.indexOf('    function logBeta('), to = html.indexOf('    // --- transforms ---');
  assert.ok(from > 0 && to > from, 'page engine boundary');
  const cp = vm.runInNewContext(html.slice(from, to) + '; clopperPearson');
  const cases = [[0, 1e5, 0, 3.68881141579242e-05], [5, 3e5, 5.41164273519562e-06, 3.88940079975844e-05], [5, 1e6, 1.62348831924117e-06, 1.16682931752088e-05]];
  cases.forEach(([x, n, lo, hi]) => { const [l, u] = cp(x, n); if (lo === 0) assert.equal(l, 0); else nearRel(l, lo, `${x}/${n} lower`); nearRel(u, hi, `${x}/${n} upper`); });
});

// ratesci's point estimate is not symmetric at the boundary: 7/7 against 0/11 gives a risk difference of 1, but
// 0/11 against 7/7 gives -0.978, and its MOVER odds ratio returns the two arms exchanged when an arm is all events.
test('zero and full cells: exchanging the arms only changes the sign (log OR, log RR, RD)', () => {
  const cells = [[7, 7, 0, 11], [10, 10, 3, 29], [5, 56, 0, 29], [0, 20, 0, 20], [7, 7, 11, 11], [3, 9, 5, 14]];
  for (const sm of ['OR', 'RR', 'RD']) for (const [e1, n1, e2, n2] of cells) {
    const [p, q] = RE.studyEffects([{ e1, n1, e2, n2 }, { e1: e2, n1: n2, e2: e1, n2: n1 }], sm);
    assert.equal(p.included, q.included, `${sm} ${e1}/${n1} ${e2}/${n2}`);
    if (!p.included) continue;
    near(p.te, -q.te, `${sm} ${e1}/${n1} ${e2}/${n2} estimate`, 1e-12);
    near(p.se, q.se, `${sm} ${e1}/${n1} ${e2}/${n2} SE`, 1e-12);
    assert.deepEqual([p.e1, p.n1, p.e2, p.n2], [e1, n1, e2, n2], 'counts shown are the counts entered');
  }
  const [rd] = RE.studyEffects([{ e1: 0, n1: 11, e2: 7, n2: 7 }], 'RD');
  assert.equal(rd.te, -1);
});

// Reference: the conditional likelihood written out in R (dbinom, integrate, optim), not metafor or the page.
test('equal event counts in both arms keep the between-study variance in rate-glmm (CM.EL)', () => {
  const G = require('../../../../shared/rate-glmm.js');
  const r = G.ratio(X, N1, X, N2, { model: 'CM.EL', nAGQ: 31 });
  near(r.estimate, -0.04373341561, 'log rate ratio', 1e-6);
  near(r.tau2, 0.9434845783, 'tau2', 1e-6);
  near(r.logLik, -14.2142625, 'log-likelihood', 1e-6);
  assert.ok(r.lower < -1 && r.upper > 0.9, 'interval is not the common-effect one');
});

// Reference: closed form (exp and sqrt of the 2x2 counts) and metafor 4.8-0 rma(method = "DL").
test('equal event counts and two studies in the HTA pooling engine', () => {
  const { MetaAnalysisMethods } = require('../../../../HTA/src/engine/metaMethods.js');
  const st = X.map((x, i) => ({ study: 'S' + i, effect: Math.log(N2[i] / N1[i]), se: Math.sqrt(2 / x) }));
  const r = new MetaAnalysisMethods().calculatePooledEffect(st, { method: 'DL' });
  near(r.heterogeneity.tauSquared, 1.48372375929967, 'tau2');
  // Fewer than 10 studies: the engine now uses Hartung-Knapp with a variance factor of at least 1 (base R: factor
  // 0.874 raised to 1, so estimate -/+ qt(.975, 3) / sqrt(sum(w))).
  near(r.random.ci_lower, -2.07077568236361, 'lower');
  near(r.random.ci_upper, 1.97398541642984, 'upper');
  const two = new MetaAnalysisMethods().calculatePooledEffect(st.slice(0, 2), { method: 'DL' });
  assert.equal(two.heterogeneity.predictionInterval, null, 'no prediction interval, rather than a point at the boundary');
});
