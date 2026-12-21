// Synthetic adversarial inputs from PR #1179; no study identifiers or research findings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/metaplus.js');
const close = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-6, `${label}: ${a} vs ${b}`);

test('unconstrained mixture search retains the better mode and its inference', () => {
  const y = [-.829, -.298, 1.322, .619, .46, 1.759, -1.016, -1.174, -1.662, 1.731, .36, 1.672, 2.482];
  const se = [.149, .066, .042, .268, .172, .064, .258, .109, .088, .751, .028, 1.373, .211];
  const a = M.analyse(y, se, { random: 'mixture' });
  // Independent base-R mixture optimization/profile reference reported in review.
  close(a.model.ll, -20.146720, 'log likelihood');
  close(M.fit(y, se, { random: 'mixture', fast: true }).ll, a.model.ll, 'bootstrap fit mode');
  close(a.rows[0].p, .045048, 'mean-test p');
  close(a.rows[0].lb, .036819, 'profile lower limit');
  close(a.rows[0].ub, .634212, 'profile upper limit');
  close(M.outlierTester(a.model, 1).observed, 3.162562, 'bootstrap observed statistic');
  for (const endpoint of [a.rows[0].lb, a.rows[0].ub]) {
    close(2 * (a.model.ll - M.profileLL(a.model, 0, endpoint).ll), 3.841458820694124, 'endpoint deviance');
  }
});

for (const scale of [1, 10]) test(`coincident mixture components have no outlier classification (scale ${scale})`, () => {
  const y = [-1, 1, -1, 1, -1, 1, -1, 1].map(v => v * scale);
  const m = M.fit(y, Array(8).fill(.5 * scale), { random: 'mixture' });
  close(m.tau2 / scale ** 2, .75, 'first component variance');
  close(m.tau2out / scale ** 2, .75, 'second component variance');
  assert.equal(M.outlierProb(m), null);
  assert.equal(m.pOutlier, null);
});
