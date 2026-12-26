// MaStudies.fromCI (shared/ma-studies-v1.js) turns an estimate and its confidence limits into est + SE for the
// extract page's meta-analysis feed. It refused reversed, equal and non-positive limits but accepted an estimate
// that lies OUTSIDE its own interval (a transposed digit, or limits copied from another outcome), and passed on an
// SE taken from limits that cannot belong to that estimate. Found by the R-package bug bench (lane mf-escalc);
// same class as a fault seen in metafor's conv.wald (audit rows M33/M34: partial or inconsistent limits accepted).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/ma-studies-v1.js');

test('fromCI refuses an estimate outside its own interval', () => {
  assert.equal(M.fromCI(2.5, 0.6, 1.1, 'ratio'), null, 'ratio above the upper limit');
  assert.equal(M.fromCI(0.3, 0.6, 1.1, 'ratio'), null, 'ratio below the lower limit');
  assert.equal(M.fromCI(5, -1, 2, 'linear'), null, 'difference above the upper limit');
  assert.equal(M.fromCI(-3, -1, 2, 'linear'), null, 'difference below the lower limit');
});

test('fromCI still accepts an estimate inside or on a limit, and keeps the existing refusals', () => {
  const r = M.fromCI(0.8, 0.6, 0.8 * 0.8 / 0.6, 'ratio');
  assert.ok(Math.abs(r.est - Math.log(0.8)) < 1e-15 && Math.abs(r.se - Math.log(0.8 / 0.6) / 1.959963984540054) < 1e-12);
  assert.ok(M.fromCI(0.6, 0.6, 1.1, 'ratio'), 'on the lower limit (rounded reports)');
  assert.ok(M.fromCI(2, -1, 2, 'linear'), 'on the upper limit');
  assert.deepEqual(M.fromCI(0.5, -1, 2, 'linear'), { est: 0.5, se: 3 / (2 * 1.959963984540054) });
  for (const a of [[1, 2, 1, 'ratio'], [1, 1, 1, 'linear'], [1, 0, 2, 'ratio'], [-1, 0.5, 2, 'ratio'], [NaN, 1, 2, 'linear']])
    assert.equal(M.fromCI(...a), null, JSON.stringify(a));
});
