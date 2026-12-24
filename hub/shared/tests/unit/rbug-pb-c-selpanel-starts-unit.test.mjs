// pubbias-tests selection-model panel (pubbias-tests/selmodel-panel.js): the reported maximum must not depend on the
// unit of the effects. TEST ONLY: it fails on main on purpose; the fix needs a decision (see the pull request).
//
// Fault class P1 (unit invariance) and P8 (dependence on starting values), found while checking the page against
// fault classes seen in publication-bias R packages (weightr gives a different fit after multiplying the effects by
// 1000; metafor::selmodel starts optim() from one fixed point in the unit of the data).
// The panel optimises from 10 starting points and reports the highest maximum. Five of them are metafor's, in
// absolute units (log(tau^2 + 0.001), max(tau^2, 0.01) * 4, 1e-4); five scale with the data. Where the likelihood has
// two maxima, which one is found can depend on the absolute starts, i.e. on the unit:
//
//   power weight function, 8 studies (below):   as entered        mu -3.1286 (SE 3.428), delta 1.967, logLik gain 0.6272
//                                               effects, SEs x 3  mu  0.0381 (SE 0.114), delta 0,     logLik gain 0
//   beta weight function, 20 studies (below):   as entered        mu  0.3360 (SE 0.157), logLik gain 0.0703
//                                               effects, SEs x 0.5  mu -9.8887 (SE 4.090), logLik gain 0.2237
//   (mu and SE per original unit.) metafor 4.8-0 in webR for the beta data: as entered mu 0.3356, logLik gain 0.0704;
//   x 0.01: "Error during the optimization".
// In a survey of 30 simulated data sets (k = 8 to 20) the reported mean changed with the unit in 5 for the power
// function (x 100) and 1 for the beta function; none for the step, half-normal, negative-exponential or logistic
// functions.
// Requirement: the same studies in another unit give the same fit (mean within 1% of its SE, logLik gain within 1e-3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const S = require('../../../../pubbias-tests/selmodel-panel.js');

const power8 = { yi: [-0.1197, -0.1824, 0.2831, 0.3254, -0.225, -0.6496, 0.1086, 0.0383], vi: [0.122621, 0.036625, 0.188773, 0.036746, 0.093654, 0.200316, 0.015976, 0.017636] };
const beta20 = { yi: [0.6803, 0.3275, 0.211, 0.5131, 0.2373, 0.5674, 0.4612, 0.497, -0.2401, 0.5123, 0.6789, 0.1981, -0.0988, -0.0611, 0.546, 0.7807, -0.04, 0.1557, 0.041, -0.0225],
  vi: [0.025894, 0.017353, 0.009672, 0.110128, 0.00744, 0.091481, 0.020544, 0.011506, 0.194522, 0.033713, 0.073473, 0.082969, 0.161068, 0.181284, 0.080006, 0.158883, 0.137966, 0.017084, 0.146147, 0.098725] };
const fit = (d, type, c) => S.fit(d.yi.map((y) => y * c), d.vi.map((v) => v * c * c), { type });
function same(d, type, c) {
  const a = fit(d, type, 1), b = fit(d, type, c);
  const gainA = a.ll - a.ll0, gainB = b.ll - b.ll0;
  assert.ok(Math.abs(gainA - gainB) < 1e-3, type + ': logLik gain ' + gainA.toFixed(4) + ' as entered, ' + gainB.toFixed(4) + ' with effects x ' + c);
  assert.ok(Math.abs(a.mu - b.mu / c) < 0.01 * Math.min(a.se, b.se / c), type + ': mean ' + a.mu.toFixed(4) + ' as entered, ' + (b.mu / c).toFixed(4) + ' per original unit with effects x ' + c);
}

test('power weight function: the same 8 studies with effects and SEs multiplied by 3 give the same fit', () => same(power8, 'power', 3));
test('beta weight function: the same 20 studies with effects and SEs multiplied by 0.5 give the same fit', () => same(beta20, 'beta', 0.5));
test('step function at 0.025 (control: passes on main): the same studies in another unit give the same fit', () => {
  for (const c of [0.5, 3, 100]) {
    const a = S.fit(beta20.yi, beta20.vi, { type: 'stepfun', steps: [0.025] }), b = S.fit(beta20.yi.map((y) => y * c), beta20.vi.map((v) => v * c * c), { type: 'stepfun', steps: [0.025] });
    assert.ok(Math.abs(a.mu - b.mu / c) < 1e-5 && Math.abs(a.LRT - b.LRT) < 1e-6);
  }
});
