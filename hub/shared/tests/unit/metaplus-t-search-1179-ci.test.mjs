// Synthetic adversarial inputs from review #1179, not research observations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/metaplus.js');
const tight = [0, .002, -.002, .005, -.005, 2, 2.002, 1.998, 2.005, 1.995];
const wide = [0, .02, -.02, .05, -.05, 2, 2.02, 1.98, 2.05, 1.95];
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`);

test('t confidence set includes accepted separated modes and excludes rejected gaps', () => {
  const m = M.fit(wide, Array(10).fill(.03), { random: 't-dist' });
  const ci = M.profileCI(m, 0, .95), critical = M._chisq1Quantile(.95);
  for (const value of [0, 1, 2]) {
    assert.ok(ci.intervals.some(r => r.lb <= value && value <= r.ub), `accepted location ${value} missing: ${JSON.stringify(ci)}`);
  }
  assert.equal(ci.intervals.length, 3);
  for (const value of [.15, 1.85]) {
    assert.ok(2 * (m.ll - M.profileLL(m, 0, value).ll) > critical);
    assert.ok(!ci.intervals.some(r => r.lb <= value && value <= r.ub));
  }
  for (const r of ci.intervals) for (const endpoint of [r.lb, r.ub]) {
    close(2 * (m.ll - M.profileLL(m, 0, endpoint).ll), critical);
  }
});
