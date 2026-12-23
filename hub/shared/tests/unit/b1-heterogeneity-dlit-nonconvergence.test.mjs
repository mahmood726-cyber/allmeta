import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../../../../heterogeneity/tau2-more-panel.js');

// Adversarial regression input: DLIT has a two-cycle, not a PM limit.
const yi = [-0.8, -0.6, -0.7, -0.5];
const vi = [0.1, 0.1, 0.001, 0.0001];

test('DLIT refuses a two-cycle instead of reporting PM as its limit', () => {
  const step = (t) => {
    const q = P._qAt(yi, vi, t);
    return Math.max(0, (q.Q - q.trPV) / q.trP);
  };
  const upper = step(0);
  assert.ok(upper > 1e-5);
  assert.equal(step(upper), 0);
  assert.equal(step(step(upper)), upper);
  assert.equal(P._iterate(step, 0, 1e-5, 100000).conv, false);
  assert.throws(() => P.estimate(yi, vi, 'DLIT'),
    (e) => e.refusal === true && /did not converge/.test(e.message));
});

test('nonconvergence is retained in the row and CSV without a numeric result or convergence promise', () => {
  const res = P.compute(yi.map((est, i) => ({ est, v: vi[i] })), { methods: ['DLIT', 'SJIT'] });
  const row = res.rows[0];
  assert.match(row.refused || '', /did not converge/);
  assert.equal(row.tau2, undefined);
  assert.equal(row.limit, undefined);
  assert.equal(row.pooled, undefined);
  assert.ok(Number.isFinite(res.rows[1].tau2), 'other estimators still run');
  const csvRow = P.toCSV(res).split('\n')[1];
  assert.deepEqual(csvRow.split(',').slice(2, 13), Array(11).fill(''));
  assert.match(csvRow, /Not computed: .*did not converge/);
  assert.doesNotMatch(P.rScript(res), /goes to the limit/);
});
