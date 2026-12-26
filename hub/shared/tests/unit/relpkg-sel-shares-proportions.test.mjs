// Related-package fault register, lane "sel": heterogeneity shares, proportions, weighted medians.
// Register rows (altmeta): 213 (I2-type shares not truncated at 0), 217 (-Inf for identical effects),
// 214 / 215 (0.5 added to every study under the double-arcsine / arcsine transformation when any study has zero
// events), 218 (weighted median found with absolute smoothing and tolerance, so the result depends on the unit),
// 221 (AUC returned as 0 when it cannot be computed), 223 (logit back-transformation overflows to NaN).
// Expected values are worked out from the formulas in the comments.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const Core = require('../../../../shared/ma-core.js');
globalThis.AlmMaCore = Core;
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
const HetCI = require('../../../../shared/heterogeneity-ci.js');
const SingleArm = require('../../../../proportion-ma/single-arm.js');
const PoolMed = require('../../../../quantile-ma/pool-medians.js');
const Dta = require('../../../../shared/dta-bivariate.js');
const Hta = require('../../../../HTA/src/engine/frontierMeta.js');
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b), 1e-300), `${what}: ${a} vs ${b}`);

// A named function declared inside a page's inline script, evaluated on its own (it must use nothing but Math).
function inlineFunction(html, name, deps = '') {
  const start = html.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name + ' not found');
  let depth = 0, i = html.indexOf('{', start);
  for (; i < html.length; i++) { if (html[i] === '{') depth++; else if (html[i] === '}' && --depth === 0) break; }
  return vm.runInNewContext(deps + '(' + html.slice(start, i + 1) + ')', { Math, Number });
}

test('rows 213, 217: I2 is 0, not negative and not -Inf, when the studies agree more closely than chance or exactly', () => {
  // effects 0.50, 0.52, 0.49, 0.51 with variances 0.01, 0.04, 0.09, 0.0225:
  // weights 100, 25, 11.11.., 44.44..; Q = sum w (y - ybar_w)^2 is about 0.0117 on 3 df, so (Q - df) / Q is about -255
  const y = [0.50, 0.52, 0.49, 0.51], v = [0.01, 0.04, 0.09, 0.0225];
  let sw = 0, swy = 0; y.forEach((x, i) => { sw += 1 / v[i]; swy += x / v[i]; });
  const m = swy / sw, Q = y.reduce((s, x, i) => s + (x - m) ** 2 / v[i], 0);
  assert.ok(Q < 3 && (Q - 3) / Q < -200, 'the untruncated share is far below 0 here');
  for (const method of ['DL', 'REML', 'PM', 'ML', 'FE']) {
    const p = Core.pool(y, v, { method });
    near(p.Q, Q, 1e-10, 'Q ' + method);
    assert.equal(p.I2, 0, 'I2 ' + method); assert.equal(p.tau2, 0, 'tau2 ' + method);
    const same = Core.pool([0.5, 0.5, 0.5, 0.5], v, { method });
    assert.equal(same.Q, 0); assert.equal(same.I2, 0, 'identical effects, ' + method); assert.equal(same.tau2, 0);
    assert.ok(Number.isFinite(same.se) && same.se > 0);
  }
  // Q-profile interval for identical effects: both limits 0, nothing fails
  const qp = HetCI.qProfileCI([{ est: 1, se: 0.1 }, { est: 1, se: 0.2 }, { est: 1, se: 0.3 }]);
  for (const q of ['tau2Lo', 'tau2Hi', 'I2Lo', 'I2Hi']) assert.equal(qp[q], 0, q);
  // single-group means page (meta's convention: I2 as a fraction, H at least 1)
  const sa = SingleArm.fit([{ mean: 1, sd: 1, n: 25 }, { mean: 1, sd: 2, n: 25 }, { mean: 1, sd: 3, n: 25 }], { sm: 'MRAW', method: 'DL' });
  assert.equal(sa.Q, 0); assert.equal(sa.I2, 0); assert.equal(sa.tau2, 0);
  // the heterogeneity page's own card
  assert.match(read('heterogeneity/index.html'), /const I2 = df > 0 && Q0 > df \? 100\*\(Q0-df\)\/Q0 : 0;/);
});

test('rows 214, 215: a study with zero events does not add 0.5 to the other studies (or to itself) under the arcsine transformations', () => {
  const html = read('proportion-ma/index.html');
  const ft = inlineFunction(html, 'ftTransform'), logit = inlineFunction(html, 'logitTransform');
  // Freeman-Tukey of 0/50: (asin(sqrt(0/51)) + asin(sqrt(1/51))) / 2, variance 1/(4*50 + 2); of 3/60: uses 3 and 60 as entered
  near(ft(0, 50).y, 0.5 * Math.asin(Math.sqrt(1 / 51)), 1e-15, 'FT 0/50'); near(ft(0, 50).v, 1 / 202, 1e-15, 'FT var');
  near(ft(3, 60).y, 0.5 * (Math.asin(Math.sqrt(3 / 61)) + Math.asin(Math.sqrt(4 / 61))), 1e-15, 'FT 3/60');
  assert.notEqual(ft(3, 60).y, ft(3.5, 61).y);
  assert.match(html, /if \(trans === 'ft'\) t = ftTransform\(r\.x, r\.n\);/); // the page passes the counts as entered
  // pooled Freeman-Tukey value of 0/50, 3/60, 5/40, 8/120 (inverse variance): 0.2412839913800 by this sum;
  // with 0.5 added to every study it would be 0.2615
  const rows = [[0, 50], [3, 60], [5, 40], [8, 120]];
  const pool = (f) => { let sw = 0, swy = 0; for (const [x, n] of rows) { const t = f(x, n); sw += 1 / t.v; swy += t.y / t.v; } return swy / sw; };
  near(pool(ft), 0.2412839913800242, 1e-12, 'pooled FT');
  assert.ok(Math.abs(pool((x, n) => ft(x + 0.5, n + 1)) - 0.2614826946756403) < 1e-9 && pool((x, n) => ft(x + 0.5, n + 1)) - pool(ft) > 0.02);
  const fe = Core.pool(rows.map(([x, n]) => ft(x, n).y), rows.map(([x, n]) => ft(x, n).v), { method: 'FE' });
  near(fe.mu, 0.2412839913800242, 1e-12, 'ma-core pooled FT');
  // logit: only the study at the boundary gets 0.5 (and n + 1)
  near(logit(0, 50).y, Math.log(0.5 / 50.5), 1e-15, 'logit 0/50'); near(logit(3, 60).y, Math.log(3 / 57), 1e-15, 'logit 3/60');
  // Pairwiseai (arcsine and Freeman-Tukey measures): the per-study functions use the counts as entered
  const pw = read('Pairwiseai/app.js');
  const pas = inlineFunction(pw, 'calculateArcsineProportion'), pft = inlineFunction(pw, 'calculateFreemanTukeyProportion');
  assert.equal(pas(0, 50).yi, 0); near(pas(0, 50).vi, 1 / 200, 1e-15, 'PAS var'); near(pas(3, 60).yi, Math.asin(Math.sqrt(0.05)), 1e-15, 'PAS 3/60');
  near(pft(0, 50).yi, Math.asin(Math.sqrt(1 / 51)), 1e-15, 'PFT 0/50'); near(pft(3, 60).yi, Math.asin(Math.sqrt(3 / 61)) + Math.asin(Math.sqrt(4 / 61)), 1e-15, 'PFT 3/60');
  const bundle = read('Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html');
  for (const name of ['calculateArcsineProportion', 'calculateFreemanTukeyProportion']) assert.equal(String(inlineFunction(bundle, name)), String(inlineFunction(pw, name)));
  // single rates: square-root and Freeman-Tukey rates take no increment; the log rate adds 0.5 to the zero study only
  const rates = [{ events: 0, time: 100 }, { events: 3, time: 120 }, { events: 5, time: 90 }];
  for (const sm of ['IRS', 'IRFT']) assert.deepEqual(SingleArm.fit(rates, { sm }).studies.map((s) => s.incr), [0, 0, 0], sm);
  near(SingleArm.fit(rates, { sm: 'IRFT' }).studies[0].te, 0.5 * Math.sqrt(1 / 100), 1e-15, 'IRFT 0 events');
  near(SingleArm.fit(rates, { sm: 'IRS' }).studies[1].te, Math.sqrt(3 / 120), 1e-15, 'IRS 3 events');
  const ln = SingleArm.fit(rates, { sm: 'IRLN' }).studies;
  assert.deepEqual(ln.map((s) => s.incr), [0.5, 0, 0]); near(ln[1].te, Math.log(3 / 120), 1e-15, 'IRLN 3 events');
});

test('row 223: back-transformation from the logit scale stays a proportion at the extremes', () => {
  const back = inlineFunction(read('proportion-ma/index.html'), 'logitBack');
  assert.equal(back(-800), 0); assert.equal(back(800), 1); assert.equal(back(0), 0.5);
  assert.ok(!Number.isNaN(back(-Infinity)) && !Number.isNaN(back(Infinity)));
  near(back(2), Math.exp(2) / (1 + Math.exp(2)), 1e-15, 'logitBack(2)');
});

test('row 218: weighted medians do not depend on the unit of the values', () => {
  // Hmisc::wtd.quantile definition used by metamedian: total weight n = 8, position 1 + (n - 1) / 2 = 4.5,
  // so the median is half way between the values at cumulative weights 4 and 5.
  // weights 2, 2, 2, 2 on 1, 2, 3, 4: cumulative 2, 4, 6, 8 -> values 2 and 3 -> 2.5
  // weights 1, 1, 1, 5 on 1, 2, 3, 4: cumulative 1, 2, 3, 8 -> values 4 and 4 -> 4
  assert.deepEqual(PoolMed.wtdQuantile([1, 2, 3, 4], [2, 2, 2, 2], [0.5]), [2.5]);
  assert.deepEqual(PoolMed.wtdQuantile([1, 2, 3, 4], [1, 1, 1, 5], [0.5]), [4]);
  assert.deepEqual(PoolMed.wtdQuantile([4, 1, 3, 2], [5, 1, 1, 1], [0.5]), [4]); // order of entry does not matter
  const y = [0.8893, 1.5854, 1.3481, 1.4416, 0.2175, 0.7861, 1.6209, -0.0120, 0.4694, 1.3713, 0.3394, -0.4459, 0.0173];
  const w = [123, 306, 231, 13598, 5069, 1541, 2545, 88391, 7499, 1716, 50634, 2498, 16913];
  const base = PoolMed.poolMed(y, w, true, 0.95);
  for (const c of [1e-6, 1e-4, 1e3]) {
    const s = PoolMed.poolMed(y.map((x) => x * c), w, true, 0.95);
    for (const q of ['est', 'lb', 'ub']) near(s[q], base[q] * c, 1e-14, `pool.med ${q} x${c}`);
    near(PoolMed.wtdQuantile([1, 2, 3, 4].map((x) => x * c), [2, 2, 2, 2], [0.5])[0], 2.5 * c, 1e-15, 'wtd.quantile x' + c);
  }
  // HTA Mendelian-randomisation weighted median (Bowden et al. 2016): equal weights on 1, 2, 3, 10 put the
  // mid-points of the weight steps at 1/8, 3/8, 5/8, 7/8, so the 50% point is half way between 2 and 3
  const mr = new Hta.MendelianRandomizationMA();
  assert.equal(mr._weightedMedianOf([1, 2, 3, 10], [1, 1, 1, 1]), 2.5);
  near(mr._weightedMedianOf([1e-4, 2e-4, 3e-4, 10e-4], [1, 1, 1, 1]), 2.5e-4, 1e-14, 'MR weighted median, small unit');
  // weights 5, 1, 1 on 3, 1, 2: sorted 1, 2, 3 with mid-points 0.5/7, 1.5/7, 4.5/7 -> 2 + (3.5 - 1.5) / 3 = 2.6667
  near(mr._weightedMedianOf([3, 1, 2], [5, 1, 1]), 2 + 2 / 3, 1e-14, 'MR weighted median, unequal weights');
});

test('row 221: an AUC that cannot be computed is reported as missing, not as 0', () => {
  const rows = [{ tp: 20, fp: 5, fn: 3, tn: 60 }, { tp: 30, fp: 8, fn: 6, tn: 80 }, { tp: 15, fp: 2, fn: 5, tn: 40 }, { tp: 25, fp: 10, fn: 4, tn: 70 }];
  const fixed = Dta.fit(rows, { method: 'fixed' }); // no between-study variation fitted: no SROC curve, so no AUC
  assert.equal(fixed.auc, null); assert.equal(fixed.srocSlope, null);
  const re = Dta.fit(rows, {});
  if (re.auc !== null) for (const a of [...re.auc.rg, ...re.auc.naive]) assert.ok(a > 0 && a < 1, 'AUC ' + a);
});
