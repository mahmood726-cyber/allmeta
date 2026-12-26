// IPD-Meta-Pro "Living SR" dashboard: same p value as the main result, information size only for a chosen effect.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../../../../IPD-Meta-Pro/', import.meta.url));
process.env.IPD_TEST_PAGE = process.env.IPD_TEST_PAGE || path.join(app, 'ipd-meta-pro.html');
const { page } = createRequire(import.meta.url)(path.join(app, 'tests', 'lane-harness.cjs'));
const p = page();
const call = (code, data) => { p.sandbox.__d = data; return JSON.parse(p.run(`JSON.stringify(${code})`)); };

// Seven trials (log hazard ratio, SE). R: metafor 4.8, rma(y, sei = s, test = "knha").
const y = [-0.46550972, 0.05423891, 0.05633776, -0.45159766, -1.06706664, -0.45783577, 0.20254732];
const s = [0.279784, 0.3022658, 0.3667372, 0.2073265, 0.4233517, 0.2395431, 0.3425993];
const n = [60, 90, 45, 130, 75, 110, 52];
const setup = (scale = 1) => call(`(() => {
  const st = __d.y.map((e, i) => ({ study: 'T' + i, effect: e * __d.k, se: __d.s[i] * __d.k, variance: Math.pow(__d.s[i] * __d.k, 2), n: __d.n[i] }));
  const pooled = MetaAnalysis.applyHKSJ(MetaAnalysis.randomEffectsREML(st.map(x => x.effect), st.map(x => x.variance)), st.map(x => x.effect), st.map(x => x.variance));
  APP.data = Array.from({ length: 562 }, () => ({}));
  APP.config = { ...APP.config, outcomeType: 'survival', effectMeasure: 'HR', confLevel: 0.95, useHKSJ: true, reMethod: 'REML' };
  APP.results = { studies: st, pooled };
  return 1;
})()`, { y, s, n, k: scale });

test('the dashboard repeats the p value of the main result', () => {
  setup();
  const snap = call('LivingReviewMonitor.snapshot(APP.results)');
  assert.ok(Math.abs(snap.pValue - 0.0648728) < 1e-4, `p = ${snap.pValue}, metafor knha gives 0.0649`);
  assert.equal(snap.significant, false);
});

test('information size needs a chosen effect and agrees with R', () => {
  setup();
  assert.equal(call('LivingReviewMonitor.calculateOIS(APP.results, NaN)'), null);
  const o = call('LivingReviewMonitor.calculateOIS(APP.results, Math.log(0.8))');
  assert.ok(Math.abs(o.percentComplete - 42.4892) < 0.05, `${o.percentComplete}`);
  assert.ok(Math.abs(o.ois - 1323) <= 2, `${o.ois}`);
  assert.equal(o.reachedOIS, false);
  // The unit of the outcome must not matter: ten times the effects and a target ten times as large.
  setup(10);
  const o10 = call('LivingReviewMonitor.calculateOIS(APP.results, 10 * Math.log(0.8))');
  assert.ok(Math.abs(o10.percentComplete - o.percentComplete) < 0.01);
});
