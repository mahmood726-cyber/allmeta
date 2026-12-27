// IPD-Meta-Pro, Beyond-R 12 "Limit Meta-Analysis": it printed the PET intercept under the reference of Ruecker 2011.
// Reference: metasens::limitmeta(metagen(y, s, method.tau = "REML"), method.adjust = "beta0").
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
const near = (a, b, what, tol = 2e-4) => assert.ok(typeof a === 'number' && Math.abs(a - b) < tol * Math.max(1, Math.abs(b)), `${what}: ${a}, R gives ${b}`);
const run = (y, s) => call('BeyondR40.limitMetaAnalysis(__d)', y.map((yi, i) => ({ yi, vi: s[i] ** 2, study: `S${i}` })));

test('limit estimate, SE and small-study test equal metasens', () => {
  // columns: TE.adjust, seTE.adjust, Q.small, its p-value
  for (const [y, s, est, se, q, pv] of [
    [[-0.46550972436371857, 0.05423890755438808, 0.05633775703134831, -0.4515976572251937, -1.0670666363935681, -0.4578357684916906, 0.2025473239088799],
      [0.27978399954644734, 0.30226580026225763, 0.3667371570745115, 0.2073265366407076, 0.42335169700971464, 0.23954305501573261, 0.34259931470838567],
      -0.4440367817, 0.3861475748, 0.3110679418, 0.5770255918],
    [[-0.05, -0.1, -0.35, -0.5, -0.6, -0.9, -0.8, -1.3], [0.08, 0.1, 0.2, 0.25, 0.3, 0.4, 0.42, 0.5], -0.04019491609, 0.189533261195, 17.815637992543, 0.000024337476],
    [[0.9, 0.1, 0.5, -0.2, 1.4, 0.3], [0.1, 0.12, 0.2, 0.25, 0.3, 0.4], 0.474205566, 0.360719066, 0.95229586, 0.329135594]]) {
    const r = run(y, s);
    near(r.limitEstimate.estimate, est, 'estimate');
    near(r.limitEstimate.se, se, 'SE');
    near(r.biasAssessment.statistic, q, 'Q - Q\'');
    near(r.biasAssessment.pValue, pv, 'p');
  }
});

test('equal standard errors are refused, not extrapolated', () => {
  assert.match(run([0.1, 0.3, 0.5, 0.2], [0.2, 0.2, 0.2, 0.2]).error, /same standard error/);
});
