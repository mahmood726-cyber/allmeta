// IPD-Meta-Pro Beyond-R 20 (Internal-External CV): coverage of left-out trials, checked against R.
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

const cv = (y, s, k = 1) => call(`(APP.config = { ...APP.config, confLevel: 0.95 }, BeyondR40.internalExternalCV(__d))`, y.map((e, i) => ({ study: 'T' + i, yi: e * k, vi: (s[i] * k) ** 2 })));
const near = (a, b, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) < 2e-3, `${what}: ${a}, R gives ${b}`);

test('prediction intervals of left-out trials include their own sampling error, as in R', () => {
  // R: rma(y[-i], sei = s[-i]); b +/- qt(.975, k - 2) * sqrt(se^2 + tau2 + s[i]^2)
  const r = cv([-0.46550972, 0.05423891, 0.05633776, -0.45159766, -1.06706664, -0.45783577, 0.20254732], [0.279784, 0.3022658, 0.3667372, 0.2073265, 0.4233517, 0.2395431, 0.3425993]);
  near(r.results[0].interval?.lower, -1.280979, 'lower');
  near(r.results[4].interval.upper, 0.886196, 'upper');
  assert.equal(r.summary.coverage, 100); // was 42.9 with "Undercoverage detected"
  assert.match(r.interpretation.coverage, /compatible with the expected coverage/);
});

test('a real shortfall is still reported', () => {
  const r = cv([0.1, 0.12, 0.09, 0.11, 0.1, 0.12, 0.09, 0.11, 0.1, 0.12, 0.09, 0.11, 3, -3, 2.8, -2.9], Array(16).fill(0.1));
  assert.equal(r.results.filter(x => x.covered).length, 13);
  near(r.summary.coveragePValue, 0.042938, 'pbinom(13, 16, .95)');
  assert.match(r.interpretation.coverage, /fewer than expected/);
});

test('the verdict does not depend on the unit of the outcome', () => {
  const y = [-1.2, 0.4, -0.9, -2.1, -0.3], s = [0.5, 0.6, 0.7, 0.4, 0.8];
  assert.deepEqual(cv(y, s, 0.01).interpretation, cv(y, s, 100).interpretation);
});
