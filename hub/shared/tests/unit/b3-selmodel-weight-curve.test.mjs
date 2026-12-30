// pubbias-tests selection-model panel: the weight-function plot. The curve is a function of the fitted delta, which
// b3-selmodel-panel.test.mjs checks against metafor 4.8-0 selmodel(); this test checks the curve's shape and the svg.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const P = require('../../../../pubbias-tests/selmodel-panel.js');
const yi = [0.5, 0.4, 0.6, 0.2, 0.1, 0.35, 0.7, 0.05], se = [0.1, 0.2, 0.15, 0.2, 0.25, 0.12, 0.3, 0.22];
test('step curve has two points per interval and its heights are the fitted deltas', () => {
  const r = P.fit(yi, se.map((x) => x * x), { type: 'stepfun', steps: [0.025] }), c = P.weightCurve('stepfun', r);
  assert.equal(c.length, 2 * r.delta.length);
  assert.equal(c[0].w, r.delta[0].estimate); assert.equal(c[2].w, r.delta[1].estimate);
});
test('half-normal curve starts at 1 and does not increase; svg is non-empty', () => {
  const r = P.fit(yi, se.map((x) => x * x), { type: 'halfnorm' }), c = P.weightCurve('halfnorm', r);
  assert.equal(c[0].w, 1); for (let i = 1; i < c.length; i++) assert.ok(c[i].w <= c[i - 1].w + 1e-12);
  const s = P.weightSvg(c); assert.ok(s.startsWith('<svg') && s.includes('<path'));
});
// metafor 4.8-0: values returned by plot(selmodel(...)) for fixed delta at p = 1e-5, 0.25, 0.5, 0.75, 1 - 1e-5 for delta given by hand:
// res <- rma(yi, vi, method = "ML"); plot(selmodel(res, type = "power", delta = 0.198), n = 5)$ys
test('the text alternative reads a step function inside its intervals, not at the nearest cut-point', () => {
  const s = P.weightSvg(P.weightCurve('stepfun', { steps: [0.025, 1], delta: [{ estimate: 1 }, { estimate: 0.2 }] }), { type: 'stepfun' });
  assert.ok(s.includes('weight 1.000 at p = 0.01, 0.200 at p = 0.5 and 0.200 at p = 0.99'));
});
test('continuous weights equal metafor plot() at the same delta, the ends included', () => {
  const R = {
    beta: { delta: [0.4, 0.8], w: [1000.002, 2.43343141, 1.74110113, 1.56810536, 10.00006] },
    halfnorm: { delta: [2.5], w: [1, 0.855345327, 0.535261429, 0.245060539, 0.0820849986] },
    negexp: { delta: [2.7], w: [1, 0.509156421, 0.259240261, 0.131993843, 0.0672055127] },
    logistic: { delta: [3.2], w: [1, 0.620051038, 0.33596323, 0.166345393, 0.0783314456] },
    power: { delta: [0.198], w: [0.99999802, 0.944629615, 0.87175824, 0.759965438, 0.102329299] }
  };
  for (const type of Object.keys(R)) {
    const c = P.weightCurve(type, { delta: R[type].delta.map((estimate) => ({ estimate })) }, 5);
    c.forEach((q, i) => assert.ok(Math.abs(q.w - R[type].w[i]) <= 1e-4 * Math.max(1e-3, R[type].w[i]), type + ' ' + i + ' ' + q.w + ' ' + R[type].w[i]));
  }
});
test('a beta weight that is very large at the ends does not flatten the plot, and the note says so', () => {
  const c = P.weightCurve('beta', { delta: [{ estimate: 0.26 }, { estimate: 1.17 }] }), s = P.weightSvg(c, { type: 'beta', pvals: [0.01, 0.3] });
  const ys = [...s.match(/<path d="([^"]+)"/)[1].matchAll(/,([\d.]+)/g)].map((m) => +m[1]);
  assert.ok(ys.filter((y) => y < 170).length > 3); assert.ok(ys.every((y) => y >= 12 - 0.1));
  assert.ok(s.includes('goes above the plot') && s.includes('has no unit') && !s.includes('stroke-dasharray')); assert.equal(s.split('selp-pmark').length, 3);
});
