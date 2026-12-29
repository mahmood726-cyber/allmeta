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
  const r = P.fit(yi, se, { type: 'stepfun', steps: [0.025] }), c = P.weightCurve('stepfun', r);
  assert.equal(c.length, 2 * r.delta.length);
  assert.equal(c[0].w, r.delta[0].estimate); assert.equal(c[2].w, r.delta[1].estimate);
});
test('half-normal curve starts at 1 and does not increase; svg is non-empty', () => {
  const r = P.fit(yi, se, { type: 'halfnorm' }), c = P.weightCurve('halfnorm', r);
  assert.equal(c[0].w, 1); for (let i = 1; i < c.length; i++) assert.ok(c[i].w <= c[i - 1].w + 1e-12);
  const s = P.weightSvg(c); assert.ok(s.startsWith('<svg') && s.includes('<path'));
});
