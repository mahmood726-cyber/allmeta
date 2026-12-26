// IPD-Meta-Pro, Beyond-R 2 "Approx Bayesian PI": it added (width of the tau2 interval / 3.92)^2, a tau^4 quantity, and the mean
// sampling variance to tau2, so the interval depended on the unit of the outcome.
// Reference: numerical integration in R (integrate(), uniform priors on mu and tau; Higgins, Thompson, Spiegelhalter 2009).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../../../../IPD-Meta-Pro/', import.meta.url));
process.env.IPD_TEST_PAGE = process.env.IPD_TEST_PAGE || path.join(app, 'ipd-meta-pro.html');
const { page } = createRequire(import.meta.url)(path.join(app, 'tests', 'lane-harness.cjs'));
const p = page();
const call = (code, data) => { p.sandbox.__d = data; return JSON.parse(p.run(`JSON.stringify(${code})`)); };
const Y = [-0.46550972436371857, 0.05423890755438808, 0.05633775703134831, -0.4515976572251937, -1.0670666363935681, -0.4578357684916906, 0.2025473239088799];
const S = [0.27978399954644734, 0.30226580026225763, 0.3667371570745115, 0.2073265366407076, 0.42335169700971464, 0.23954305501573261, 0.34259931470838567];
const run = (y, s, c = 1) => call('BeyondR40.approxBayesianPI(__d)', y.map((yi, i) => ({ yi: c * yi, vi: (c * s[i]) ** 2 })));
const near = (a, b, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) < 1e-5 * Math.max(1, Math.abs(b)), `${what}: ${a}, R gives ${b}`);

test('credible and prediction interval equal the integrals in R', () => {
  for (const [r, ref] of [[run(Y, S), [-0.664618228, 0.061489375, -1.176301753, 0.575573894]],
    [run([0.9, 0.1, 0.5, -0.2, 1.4, 0.3], [0.1, 0.12, 0.2, 0.25, 0.3, 0.4], 10), [-2.0833499, 12.0667751, -13.2099578, 23.1943239]]]) {
    [r.credibleInterval.lower, r.credibleInterval.upper, r.predictionInterval.lower, r.predictionInterval.upper].forEach((v, i) => near(v, ref[i], `limit ${i}`));
  }
});

test('the interval does not depend on the unit of the outcome', () => {
  const a = run(Y, S).predictionInterval, b = run(Y, S, 100).predictionInterval;
  near(b.lower / 100, a.lower, 'lower');
  near(b.upper / 100, a.upper, 'upper');
});

test('the prior is stated, and few studies carry a warning', () => {
  assert.match(run(Y, S).prior, /uniform on the mean and on tau$/);
  assert.match(run(Y.slice(0, 3), S.slice(0, 3)).prior, /depends strongly/);
});

test('a missing or text value is refused and does not hang the page', () => {
  const code = d => `JSON.stringify(BeyondR40.approxBayesianPI(${d}))`;
  for (const bad of ['{ vi: 0.04 }', '{ yi: 0.2, vi: NaN }', '{ yi: "0.2", vi: "0.04" }', '{ yi: 0.2, vi: 0 }'])
    assert.match(String(JSON.parse(vm.runInContext(code(`[{ yi: 0.1, vi: 0.04 }, { yi: 0.3, vi: 0.05 }, { yi: 0.5, vi: 0.02 }, ${bad}]`), p.sandbox, { timeout: 15000 })).error), /no usable effect/);
});
