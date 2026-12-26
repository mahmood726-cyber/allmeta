// shared/trimfill.js (funnel-plot, limit-ma, spec-collapse, grade-sof): identical effects with unequal SEs.
// The pooled mean of identical effects can come back one bit off (five 1s: 0.9999999999999999). Every study then
// counted as lying on one side of the mean, and trim and fill invented up to half as many studies again.
// R (meta 8.5-0, values as in b3-codex-878-trimfill-zero-residual.test.mjs):
//   trimfill(metagen(c(1,1,1,1,1), c(.1,.2,.3,.4,.1), method.tau = "DL"), left = TRUE, ma.common = TRUE)
//   k0 0, TE.random 1, seTE.random 0.064234527308662706
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const T = require('../../../../shared/trimfill.js');

test('identical effects: nothing is filled in, and the SE stays R\'s', () => {
  const vi = [0.1, 0.2, 0.3, 0.4, 0.1].map((s) => s * s);
  for (const method of ['FE', 'DL', 'REML', 'PM']) for (const side of ['left', 'right', undefined]) {
    const r = T.trimAndFill([1, 1, 1, 1, 1], vi, { method, side });
    assert.equal(r.k0, 0, `${method} ${side}`);
    assert.equal(r.imputed.length, 0);
    assert.ok(Math.abs(r.se - 0.064234527308662706) < 1e-12, `${method} se ${r.se}`);
  }
});
test('identical effects of any size and number: k0 = 0', () => {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const y of [0.1, 0.2, 0.3, 0.7, -0.45, 1.1, 1e-6, 12345.6]) for (const k of [3, 5, 10, 15]) for (let i = 0; i < 10; i++) {
    const vi = Array.from({ length: k }, () => ((0.05 + 0.4 * rnd()) * Math.abs(y)) ** 2);
    const r = T.trimAndFill(Array(k).fill(y), vi, { method: i % 2 ? 'DL' : 'FE' });
    assert.equal(r.k0, 0, `y ${y}, k ${k}, set ${i}`);
  }
});
test('an asymmetric funnel is still filled', () => {
  const r = T.trimAndFill([0.1, 0.15, 0.2, 0.3, 0.45, 0.6, 0.8, 0.9], [0.05, 0.06, 0.08, 0.12, 0.2, 0.28, 0.35, 0.4].map((s) => s * s), { method: 'FE' });
  assert.ok(r.k0 >= 2, 'k0 ' + r.k0);
});
