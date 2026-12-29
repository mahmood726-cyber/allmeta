// forest-plot/viz-forests.js: rainforest, thick forest, caterpillar. Numbers only: weights, densities, intervals.
// R check of the same numbers (metafor weights(), dnorm()) runs in validation/sweep (slice "plots").
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmHetCI = require('../../../../shared/heterogeneity-ci.js');
globalThis.AlmForestPooling = require('../../../../forest-plot/pooling-options.js');
const V = require('../../../../forest-plot/viz-forests.js');
const S = [{ label: 'a', est: 0.1, se: 0.2 }, { label: 'b', est: 0.4, se: 0.15 }, { label: 'c', est: -0.1, se: 0.3 }];

test('weights are percent and sum to 100; rain draws a non-empty svg', () => {
  const d = V.build(S, { type: 'rain' });
  assert.ok(Math.abs(d.rows.reduce((s, r) => s + r.weight, 0) - 100) < 1e-9);
  const s = V.svg(d); assert.ok(s.startsWith('<svg') && s.includes('<path') && s.includes('<rect'));
});
test('pdf equals the normal density', () => { assert.ok(Math.abs(V.pdf(0, 0, 1) - 0.3989422804014327) < 1e-15); assert.ok(Math.abs(V.pdf(1, 0, 2) - 0.17603266338214976) < 1e-15); });
test('thick bar thickness follows weight; caterpillar is ordered by effect', () => {
  const t = V.svg(V.build(S, { type: 'thick' })); assert.ok(t.includes('<rect'));
  const c = V.build(S, { type: 'caterpillar' }); assert.deepEqual(c.rows.map(r => r.label), ['c', 'a', 'b']);
});
test('refuses one study and unknown type; labels are escaped', () => {
  assert.throws(() => V.build([S[0]], {}), /at least 2/); assert.throws(() => V.build(S, { type: 'x' }), /Unknown/);
  const e = V.svg(V.build([{ label: '<b>', est: 0, se: 1 }, { label: 'y', est: 1, se: 1 }], { type: 'rain' })); assert.ok(!e.includes('<b>'));
});
test('drop height and bar thickness are proportional to the weight; the null line follows the null value', () => {
  const d = V.build(S, { type: 'thick' }), h = [...V.svg(d).matchAll(/height="([\d.]+)" fill="#333"/g)].map(m => +m[1]), w = d.rows.map(r => r.weight);
  h.forEach((x, i) => assert.ok(Math.abs(x / h[0] - w[i] / w[0]) < 1e-9));
  const rise = [...V.svg(V.build(S, { type: 'rain' })).matchAll(/<path d="M([^"]*) Z" fill="#1b9e77"/g)].map(m => { const y = m[1].split(' L').map(q => +q.split(',')[1]); return Math.max(...y) - Math.min(...y); });
  rise.forEach((x, i) => assert.ok(Math.abs(x / rise[1] - w[i] / w[1]) < 0.01));
  const x = n => +V.svg(d, { nullValue: n }).match(/x1="([\d.]+)"/)[1]; assert.ok(x(0.2) > x(0));
});
