'use strict';
// B2 bundle, KNOWN_BUGS rows C11 and B23 (draft PRs #437, #434, #435 re-implemented on main).
//  #437 the two-outcome REML objective/fit at extreme scales (R reference: b2-extreme-scale-reference.R/.json)
//  #434 correlation <-> covariance conversion at extreme and subnormal variances
//  #435 a plot-formatting failure must not leave the previous report and export inputs
const { test } = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path');
const E = require('../../shared/multivariate-ma.js');
const { page } = require('./page-harness.cjs');
const ref = require('./b2-extreme-scale-reference.json');

const near = (actual, expected, tol, label) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
  `${label}: ${actual} versus ${expected} (tolerance ${tol})`);
const rel = (actual, expected, tol, label) => near(actual, expected, tol * Math.max(1e-300, Math.abs(expected)), label);

// Berkey 1998 in the page's example order (outcome 1 = PD, outcome 2 = AL).
const pd = [.47, .20, .40, .26, .56], al = [-.32, -.60, -.12, -.31, -.39];
const vp = [.0075, .0057, .0021, .0029, .0148], va = [.0077, .0008, .0014, .0015, .0304], cv = [.0030, .0009, .0007, .0009, .0072];
const berkey = s => pd.map((_, i) => ({ y: [pd[i] * s, al[i] * s], S: [[vp[i] * s * s, cv[i] * s * s], [cv[i] * s * s, va[i] * s * s]] }));
const m1 = ref.berkey.metafor_scale1;

// ---- #437: objective ---------------------------------------------------------------
for (const c of ref.cases) {
  const kind = Math.abs(Math.log10(c.scale)) >= 200 ? 'plant' : 'control';
  test(`C11/#437 ${kind}: two-outcome objective equals base R at scale ${c.scale} (${c.shape})`, () => {
    near(E._objG(c.studies, c.G), c.expected.objective, 1e-9, 'generic objective');
    near(E._obj2(c.studies, c.G[0][0], c.G[0][1], c.G[1][1]), c.expected.objective, 1e-9, 'two-outcome objective');
  });
}

// ---- #437: full fit, against metafor carried to each scale by exact equivariance ------
for (const s of [1, 1e-10, 1e-50, 1e-75, 1e-100, 1e10, 1e50, 1e75, 1e100]) {
  const kind = s === 1 ? 'control' : 'extreme scale';
  test(`C11/#437 ${kind}: Berkey fit at SD scale ${s} (variances ${s * s}) equals metafor x scale`, () => {
    const f = E.fit(berkey(s));
    for (let j = 0; j < 2; j++) {
      rel(f.mu[j] / s, m1.mu[j], 1e-6, `mu[${j}]`);
      rel(f.muSE[j] / s, m1.muSE[j], 1e-6, `SE[${j}]`);
      for (let k = 0; k < 2; k++) rel(f.G[j][k] / s / s, m1.G[j][k], 1e-5, `G[${j}][${k}]`);
    }
    // REML logLik is equivariant: logLik(s) = logLik(1) - 2(k-1) log s.
    near(f.logLik, m1.logLik - 2 * 4 * Math.log(s), 1e-6 * Math.max(1, Math.abs(f.logLik)), 'logLik');
    // ... and the R objective at the carried optimum is the minimum the fit reaches.
    const o = ref.berkey.objective_at_scaled_optimum.find(x => x.s === s).objective;
    near(E._obj2(berkey(s), f.G[0][0], f.G[0][1], f.G[1][1]), o, 1e-6 * Math.max(1, Math.abs(o)), 'objective at fit');
    assert.equal(f.diagnostic.verdict, 'interior maximum');
  });
}
for (const v of [1e-200, 1e200]) test(`C11/#437 plant: zero-effect fit at variance ${v} reaches the G = 0 boundary with R's logLik`, () => {
  const studies = Array.from({ length: 3 }, () => ({ y: [0, 0], S: [[v, 0], [0, v]] }));
  const c = ref.cases.find(x => x.scale === v && x.shape === 'zero');
  const f = E.fit(studies);
  assert.deepEqual(f.G, [[0, 0], [0, 0]]);
  assert.equal(f.optimizer.boundary, 'zero');
  near(f.logLik, -c.expected.objective - 2 * Math.log(2 * Math.PI) + Math.log(3), 1e-9, 'logLik');
  for (let j = 0; j < 2; j++) rel(f.muSE[j], Math.sqrt(v / 3), 1e-12, 'SE');
});
test('C11/#437 plant: univariate fit at variance 1e-200 equals the unit-scale fit x scale', () => {
  const y = pd, v = vp, s = 1e-100, f1 = E.fitUnivariate(y, v), fs = E.fitUnivariate(y.map(x => x * s), v.map(x => x * s * s));
  rel(fs.mu / s, f1.mu, 1e-9, 'mu'); rel(fs.se / s, f1.se, 1e-9, 'se'); rel(fs.tau2 / s / s, f1.tau2, 1e-6, 'tau2');
});
test('C11/#437 control: ordinary-scale fit is unchanged and not rescaled', () => {
  const f = E.fit(berkey(1));
  for (let j = 0; j < 2; j++) rel(f.mu[j], m1.mu[j], 1e-6, 'mu');
  assert.equal(f.optimizer.unitScale, undefined);
});
test('C11/#437 control: extreme effects with unit variances are still refused (L12)', () => {
  assert.throws(() => E.fit([1e200, -1e200, 0].map(y => ({ y: [y, y], S: [[1, 0], [0, 1]] }))), /finite results/);
});

// ---- #434: correlation <-> covariance -------------------------------------------------
const u = Number.MIN_VALUE;
test('B23/#434 plant: covFromR keeps covariances whose variance product overflows or underflows', () => {
  assert.equal(E.covFromR(1e200, 1e200, 0.5), 5e199);
  assert.equal(E.covFromR(1e-200, 4e-200, 0.5), 1e-200);
  assert.equal(E.covFromR(1e-200, 4e-200, -0.5), -1e-200);
  // Subnormal: in units of u the exact covariances sqrt(2)/2 and sqrt(18)/2 round to 1 and 2.
  assert.equal(E.covFromR(u, 2 * u, 0.5), u);
  assert.equal(E.covFromR(3 * u, 6 * u, 0.5), 2 * u);
});
test('B23/#434 control: covFromR is bit-identical for ordinary variances', () => {
  for (const [a, b, r] of [[4, 9, 0.5], [0.0075, 0.0077, 0.3], [106.2961, 3.1329, 0.59]]) assert.equal(E.covFromR(a, b, r), r * Math.sqrt(a * b));
});
test('B23/#434 plant: the page parser derives r from an extreme covariance, and the covariance from r', () => {
  const { w } = page(), parse = w.AlmMvPage.parse;
  let p = parse('A,0,1e200,0,1e200,5e199', 'cov', 0);
  assert.equal(p.rows.length, 1); assert.equal(p.rows[0].r, 0.5);
  p = parse('A,0,1e-200,0,4e-200,1e-200', 'cov', 0);
  assert.equal(p.rows.length, 1); assert.equal(p.rows[0].r, 0.5);
  p = parse('A,0,1e-200,0,4e-200,0.5', 'r', 0);
  assert.equal(p.rows[0].cov, 1e-200);
  p = parse('A,0,1e200,0,1e200', 'rhoW', -0.5);
  assert.equal(p.rows[0].cov, -5e199);
});
test('B23/#434 control: parser keeps ordinary r and still flags |r| >= 1', () => {
  const { w } = page(), parse = w.AlmMvPage.parse;
  assert.equal(parse('A,0,4,0,9,3', 'cov', 0).rows[0].r, 0.5);
  assert.equal(parse('A,0,4,0,9,6', 'cov', 0).rows[0].r, 1);
  assert.ok(!(Math.abs(parse('A,0,1e-200,0,4e-200,2e-200', 'cov', 0).rows[0].r) < 1));
});

// ---- #435: no stale report after a plot failure ----------------------------------------
const two = v => `Current A,0,${v},5e-103,${v},0\nCurrent B,1e-102,${v},0,${v},0`;
function seeded() {
  const h = page();
  assert.equal(h.w._almLastMultivariate().k, 5);
  assert.equal(h.w.AlmMvPlusUI.state().parsed.rows.length, 5);
  return h;
}
function assertCurrent(h) {
  const last = h.w._almLastMultivariate();
  assert.ok(last, 'results of the current run exist');
  assert.equal(last.k, 2);
  assert.equal(JSON.stringify(last.labels), JSON.stringify(['Current A', 'Current B']));
  const st = h.w.AlmMvPlusUI.state();
  assert.equal(st.parsed.rows.length, 2, 'report/export inputs are the current rows');
  assert.equal(st.res.status, 'ok');
  const exported = h.w.AlmMvPlusUI.resultsJSON();
  assert.equal(JSON.stringify(exported.result), JSON.stringify(last));
  assert.doesNotMatch(h.w.AlmMvPlusUI.rScript(), /Trial 1/);
  assert.doesNotMatch(h.d.getElementById('plus-results').value, /k = 5/);
}
test('C11/#435 plant: tiny-scale data (variance 1e-204) renders and replaces the previous report', () => {
  const h = seeded();
  assert.doesNotThrow(() => h.w.AlmMvPage.load(two('1e-204'), 'cov', 'C1', 'C2'));
  assertCurrent(h);
  const svg = h.d.getElementById('plot-host').innerHTML;
  assert.match(svg, /<svg /); assert.doesNotMatch(svg, /NaN|Infinity/);
  const labels = [...svg.matchAll(/<text data-tick='[xy]'[^>]*>([^<]+)<\/text>/g)].map(m => m[1]);
  assert.ok(labels.length >= 4 && labels.every(l => l.length <= 12 && Number.isFinite(Number(l))), labels.join(' '));
});
test('C11/#435 plant: tiny-scale sweep plot renders tick labels', () => {
  const h = seeded();
  h.w.AlmMvPage.load(two('1e-204'), 'cov', 'C1', 'C2');
  h.d.getElementById('plus-from').value = '0'; h.d.getElementById('plus-to').value = '0.5'; h.d.getElementById('plus-step').value = '0.5';
  let sw; assert.doesNotThrow(() => { sw = h.w.AlmMvPlusUI.runSweep(); });
  assert.ok(sw && sw.every(s => s.status === 'ok'));
  assert.match(h.d.getElementById('plus-sweep-plot').innerHTML, /<svg /);
});
test('C11/#435 plant: an unexpected plot error does not keep the previous report or export inputs', () => {
  const h = seeded();
  h.ctx.matchMedia = () => { throw new Error('planted plot failure'); };
  h.w.matchMedia = h.ctx.matchMedia;
  assert.doesNotThrow(() => h.w.AlmMvPage.load(two('1'), 'cov', 'C1', 'C2'));
  assertCurrent(h);
  assert.doesNotMatch(h.d.getElementById('plot-host').innerHTML, /<svg /);
  assert.match(h.d.getElementById('plot-host').textContent + h.d.getElementById('plot-host').innerHTML, /planted plot failure/);
});
test('C11/#435 control: ordinary data keep fixed-notation ticks', () => {
  const h = page();
  h.w.AlmMvPage.load(two('1'), 'cov', 'C1', 'C2');
  const svg = h.d.getElementById('plot-host').innerHTML;
  assert.doesNotMatch(svg, /e-\d/);
  assert.match(svg, /<text data-tick='x'[^>]*>0<\/text>/);
});
