// allmeta vs RoBMA 5.0.0 fault register, lane A: regression intercepts used as bias-adjusted estimates
// (pet-peese, pubbias-tests regression-test variants, funnel-plot Egger, limit-ma, Pairwiseai PET-PEESE).
// RoBMA faults: F1 (a predictor centred before the intercept is used or dropped) and F2 (a PET / PEESE / small-study
// term that absorbs a missing intercept and so reports bias that is not there).
// allmeta analogue: several of these engines centre the SE / precision predictor for numerical stability. The
// "adjusted" or "limit" estimate must still be the intercept at predictor = 0 (SE = 0, infinite precision), never the
// fitted value at the mean SE, and every model must contain its intercept.
// Result on unmodified main: the fault is NOT shown on the inputs below (pinned here).
// Reference: fixtures/robma-bench-a-reference.json, written by fixtures/robma-bench-a-reference.py (numpy normal
// equations with an explicit intercept column, uncentred). Data A: 12 effects with mean near 1.8 (far from 0, so a
// dropped intercept would show as a huge "bias" slope); data B: 11 effects near -0.44.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { loadPage } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const { data: D, ref: R } = JSON.parse(readFileSync(new URL('./fixtures/robma-bench-a-reference.json', import.meta.url), 'utf8'));
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: page ${a}, reference ${b}`);
const rows = (d) => d.y.map((y, i) => ({ te: y, se: d.se[i] }));
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

for (const id of ['A', 'B']) {
  test(`F1/F2 pet-peese page, data ${id}: PET and PEESE estimates are the intercepts at SE = 0`, () => {
    const p = loadPage('pet-peese/index.html', { shared: ['shared/upper-tail.js'], pick: (s) => /function trimAndFill/.test(s) });
    const { pet, peese } = p.ctx.petPeese(rows(D[id]));
    for (const [f, ref, nm] of [[pet, R[`pet|${id}`], 'PET'], [peese, R[`peese|${id}`], 'PEESE']]) {
      close(f.b0, ref.b[0], 1e-10, nm + ' intercept'); close(f.b1, ref.b[1], 1e-10, nm + ' slope');
      close(f.seB0, ref.se[0], 1e-10, nm + ' SE intercept'); close(f.seB1, ref.se[1], 1e-10, nm + ' SE slope');
    }
    // not the fitted value at the mean predictor (what a centred fit reports as its "intercept")
    const atMeanSe = pet.b0 + pet.b1 * mean(D[id].se);
    assert.ok(Math.abs(atMeanSe - pet.b0) > 0.1, 'the two candidates differ on these data, so the check above discriminates');
  });

  test(`F1/F2 pubbias-tests regression variants, data ${id}: coefficients and the "limit estimate" on the uncentred predictor`, () => {
    const RT = require('../../../../pubbias-tests/regtest-variants.js');
    const d = D[id], v = d.se.map((s) => s * s);
    const lm = RT.regtest(d.y, v, { model: 'lm', predictor: 'sei' });
    close(lm.beta[0], R[`pet|${id}`].b[0], 1e-10, 'lm intercept'); close(lm.beta[1], R[`pet|${id}`].b[1], 1e-10, 'lm slope');
    close(lm.se[0], R[`pet|${id}`].se[0], 1e-10, 'lm SE intercept'); assert.equal(lm.est, lm.beta[0], 'limit estimate is the intercept');
    const a = RT.regtest(d.y, v, { model: 'rma', predictor: 'sei', method: 'REML', test: 'z' }), ra = R[`regtest|${id}|rma|sei|REML|z`];
    close(a.tau2, ra.tau2, 1e-6, 'REML tau2'); close(a.beta[0], ra.beta[0], 1e-5, 'intercept'); close(a.beta[1], ra.beta[1], 1e-5, 'slope'); close(a.se[0], ra.se[0], 1e-5, 'SE intercept');
    const b = RT.regtest(d.y, v, { model: 'rma', predictor: 'vi', method: 'DL', test: 'knha' }), rb = R[`regtest|${id}|rma|vi|DL|knha`];
    close(b.tau2, rb.tau2, 1e-9, 'DL tau2'); close(b.beta[0], rb.beta[0], 1e-9, 'intercept'); close(b.beta[1], rb.beta[1], 1e-9, 'slope'); close(b.se[0], rb.se[0], 1e-9, 'SE intercept'); close(b.se[1], rb.se[1], 1e-9, 'SE slope');
    assert.equal(b.est, b.beta[0]);
    // predictors for which "predictor = 0" is not an infinitely large study give no limit estimate
    const ni = d.se.map((s) => Math.round(4 / (s * s)));
    assert.equal(RT.regtest(d.y, v, { model: 'rma', predictor: 'ni', method: 'DL', test: 'z', ni }).est, undefined);
    assert.equal(RT.regtest(d.y, v, { model: 'rma', predictor: 'sqrtni', method: 'DL', test: 'z', ni }).est, undefined);
  });

  test(`F2 funnel-plot Egger, data ${id}: unweighted regression of est/SE on 1/SE with an intercept`, () => {
    const html = read('funnel-plot/index.html'), a = html.indexOf('function egger(studies)'), b = html.indexOf('// Numerical support', a);
    assert.ok(a > 0 && b > a);
    const egger = vm.runInNewContext('(function (tTwoSidedP) {' + html.slice(a, b) + '; return egger; })')(() => NaN);   // the page's function text; p-value helper not needed here
    const e = egger(D[id].y.map((y, i) => ({ est: y, se: D[id].se[i] }))), ref = R[`egger|${id}`];
    close(e.alpha, ref.intercept, 1e-10, 'Egger intercept (bias)'); close(e.beta, ref.slope, 1e-10, 'slope (precision effect)');
    close(e.seAlpha, ref.se[0], 1e-10, 'SE intercept'); close(e.seBeta, ref.se[1], 1e-10, 'SE slope');
    // the same two numbers as PET with the roles of intercept and slope exchanged
    close(e.alpha, R[`pet|${id}`].b[1], 1e-9, 'Egger intercept = PET slope'); close(e.beta, R[`pet|${id}`].b[0], 1e-9, 'Egger slope = PET intercept');
  });

  test(`F1 limit-ma adjustments, data ${id}: beta0 limit estimate and its SE from the uncentred radial regression`, () => {
    globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
    const LA = require('../../../../limit-ma/limit-adjust.js');
    const r = LA.fit(rows(D[id]), { method: 'DL' }), ref = R[`limit|${id}`];
    close(r.tau2, ref.tau2, 1e-10, 'DL tau2'); close(r.alpha_r, ref.alpha, 1e-9, 'radial intercept'); close(r.beta_r, ref.beta, 1e-9, 'radial slope');
    close(r.adjust.beta0.est, ref.beta0, 1e-9, 'limit estimate beta + tau * alpha');
    close(r.adjust.beta0.se, ref.se_beta0, 1e-9, 'SE: var(beta) + tau2 var(alpha) + 2 tau cov, written without centring');
  });

  test(`F2 Pairwiseai petPeese(), data ${id}: intercepts at SE = 0`, () => {
    const c = pairwise(), d = D[id], pp = c.petPeese(d.y, d.se.map((s) => s * s));
    close(pp.pet.intercept, R[`pet|${id}`].b[0], 1e-9, 'PET'); close(pp.pet.slope, R[`pet|${id}`].b[1], 1e-9, 'PET slope'); close(pp.pet.se, R[`pet|${id}`].se[0], 1e-9, 'PET SE');
    close(pp.peese.intercept, R[`peese|${id}`].b[0], 1e-9, 'PEESE'); close(pp.peese.se, R[`peese|${id}`].se[0], 1e-9, 'PEESE SE');
  });
}

test('F2 no false small-study signal from an effect far from zero: equal effects of 5 with unequal SEs give slope 0 and intercept 5', () => {
  const se = [0.1, 0.15, 0.2, 0.3, 0.4, 0.5], y = se.map(() => 5);
  const p = loadPage('pet-peese/index.html', { shared: ['shared/upper-tail.js'], pick: (s) => /function trimAndFill/.test(s) });
  const { pet, peese } = p.ctx.petPeese(y.map((t, i) => ({ te: t, se: se[i] })));
  for (const f of [pet, peese]) { assert.ok(Math.abs(f.b0 - 5) < 1e-12); assert.ok(Math.abs(f.b1) < 1e-12); }
  const RT = require('../../../../pubbias-tests/regtest-variants.js');
  const lm = RT.regtest(y, se.map((s) => s * s), { model: 'lm', predictor: 'sei' });
  assert.ok(Math.abs(lm.beta[0] - 5) < 1e-12 && Math.abs(lm.beta[1]) < 1e-12);
});

let _pw;
function pairwise() {
  if (_pw) return _pw;
  const sink = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : (typeof k === 'symbol' ? undefined : sink)), apply: () => sink, construct: () => sink });
  const c = { console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0,
    addEventListener() {}, removeEventListener() {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
    navigator: { userAgent: 'node', hardwareConcurrency: 1 }, location: { href: 'http://localhost/', search: '', hash: '' }, document: sink, Plotly: sink, performance: { now: () => 0 }, URL,
    Blob: function () {}, Worker: function () {}, alert() {}, matchMedia: () => ({ matches: false }) };
  c.window = c; c.self = c; c.globalThis = c;
  vm.createContext(c);
  for (const f of ['shared/upper-tail.js', 'shared/ma-core.js', 'Pairwiseai/app.js']) vm.runInContext(read(f), c, { filename: f });
  return (_pw = c);
}
