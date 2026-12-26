// IPD-Meta-Pro, Beyond-R 11 "PET-PEESE + Het": tau2 was put into the predictor (sqrt(vi + tau2)) as well as into the weights, so
// the "corrected" intercept was an extrapolation beyond trials of infinite size. Reference: R, t2 <- rma(y, sei = s)$tau2;
// lm(y ~ s, weights = 1 / (s^2 + t2)) and lm(y ~ I(s^2), weights = 1 / (s^2 + t2)).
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
const run = (y, s) => call('BeyondR40.petPeeseHeterogeneity(__d)', y.map((yi, i) => ({ yi, vi: s[i] ** 2 })));
const near = (a, b, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) < 2e-4, `${what}: ${a}, R gives ${b}`);

test('the heterogeneity-corrected PET and PEESE equal the weighted regressions in R', () => {
  const cases = [
    [run([-0.05, -0.1, -0.35, -0.5, -0.6, -0.9, -0.8, -1.3], [0.08, 0.1, 0.2, 0.25, 0.3, 0.4, 0.42, 0.5]), [0.169348193, 0.040310178, 0.005678706, -0.085929526, 0.041442145, 0.08348429]],
    [run([0.9, 0.1, 0.5, -0.2, 1.4, 0.3], [0.1, 0.12, 0.2, 0.25, 0.3, 0.4]), [0.47174582, 0.61268561, 0.48427213, 0.47690081, 0.39474971, 0.29354431]],
  ];
  for (const [r, ref] of cases) {
    const h = r.heterogeneityCorrected;
    [h.PET.intercept, h.PET.se, h.PET.p, h.PEESE.intercept, h.PEESE.se, h.PEESE.p].forEach((v, i) => near(v, ref[i], `value ${i}`));
  }
  // every trial favours treatment (negative): the page reported +0.276 (0.144 to 0.409)
  near(cases[0][0].conditional.estimate, -0.085929526, 'conditional estimate');
  // the interval agrees with p = 0.083: estimate + qt(.975, 6) * SE = 0.0155
  near(cases[0][0].conditional.ci.upper, -0.085929526 + 2.4469118 * 0.041442145, 'upper limit');
});

test('equal standard errors are refused: nothing can be regressed on them', () => {
  // it gave an empty result, or by rounding an intercept with a standard error of 8e14
  for (const s of [0.2, 0.17]) assert.match(String(run([0.1, 0.3, -0.2, 0.5, 0.25, 0.4], Array(6).fill(s)).error), /same standard error/);
});
