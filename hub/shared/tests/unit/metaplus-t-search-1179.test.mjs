// Synthetic adversarial inputs from review #1179, not research observations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/metaplus.js');
const tight = [0, .002, -.002, .005, -.005, 2, 2.002, 1.998, 2.005, 1.995];
const wide = [0, .02, -.02, .05, -.05, 2, 2.02, 1.98, 2.05, 1.95];
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`);

test('t fit searches narrow location modes before selecting the normal boundary, including bootstrap fits', () => {
  const y = tight, se = Array(10).fill(.003), d = M.design(y, se);
  // Independent convolution form, also checked by base-R quadrature in the review.
  const witness = y.reduce((ll, v) => ll + M._logStudyTNu(v - 2, .003, 1e-6, 4), 0);
  close(witness, -6.565286);
  close(M.loglik('t-dist', d, [2, 1e-6, 4]), witness);
  for (const fast of [false, true]) {
    const m = M.fit(y, se, { random: 't-dist', fast });
    assert.ok(m.ll >= witness - 1e-6, `fast=${fast}: ${m.ll} below feasible ${witness}`);
    assert.ok(m.vinv > 0);
    assert.ok(M.outlierTester(m, 1).observed >= 15.2483);
  }
});

test('default constrained t search reaches the narrow-scale null without a caller warm start', () => {
  const m = M.fit(wide, Array(10).fill(.03), { random: 't-dist' });
  const warm = M.profileLL(m, 0, 0, [0, 1e-4, 4]);
  const cold = M.profileLL(m, 0, 0), lr = M.lrtZero(m, 0);
  assert.ok(warm.ll > -15.065, `narrow null witness: ${warm.ll}`);
  close(cold.ll, warm.ll);
  close(lr.llNull, cold.ll);
  // Base-R direct normal/t convolution + optim, independent of this engine.
  close(cold.ll, -15.06487604595401);
  close(lr.p, .1872163707748565);
});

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
