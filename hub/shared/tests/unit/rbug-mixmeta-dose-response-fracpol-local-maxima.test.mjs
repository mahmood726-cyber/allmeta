// mixmeta 1.2.2 bug-bench, fault class A (a fit reported as converged that is not at the maximum).
// The fractional-polynomial panel of dose-response-ma fits with opts.polish, which climbs from several starts
// and reports the result as converged (gradient ~1e-14). All of those starts had uncorrelated random effects;
// on some data the highest maximum has a correlation near +1 or -1 and none of them reached it. The values
// asserted here were found by an independent multi-start search of the same likelihood written out in R
// (webR, R 4.5.1) and, separately, in JavaScript; both agree to 5 decimals.
// NOTE: the "exact" values pinned in dose-response-ma/validate/fracpol-reference.json for these fits are the
// lower local maxima, so dose-response-fracpol-r.test.mjs disagrees with this file on them. See the PR.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const REF = JSON.parse(readFileSync(new URL('../../../../dose-response-ma/validate/fracpol-reference.json', import.meta.url), 'utf8'));
const DR = require('../../../../shared/dose-response.js');
const studiesOf = (name) => { const d = REF.datasets.find((x) => x.dataset === name); assert.ok(d, name); const by = new Map(); for (const r of d.rows) { if (!by.has(r.id)) by.set(r.id, { id: r.id, rows: [] }); by.get(r.id).rows.push(r); } return [...by.values()]; };
const fit = (name, p, proc, method) => DR.fitDR(studiesOf(name), { model: 'fp', powers: p, proc, method, covariance: 'gl', polish: true });

// [data set, powers, procedure, method, higher maximum (independent multi-start), value reported before]
const CASES = [
  ['alcohol_esoph', [2, 3], '2stage', 'reml', -114.87455, -130.44418],
  ['alcohol_esoph', [2, 2], '1stage', 'reml', -88.90629, -103.70401],
  ['alcohol_esoph', [3, 3], '1stage', 'ml', -146.21871, -158.57041],
  ['coffee_stroke', [0, 2], '1stage', 'ml', 10.43771, 9.98673],
  ['sim_os', [-1, 0], '1stage', 'reml', -22.15364, -22.43332],
];
for (const [name, p, proc, method, best, before] of CASES) {
  test(`${name} FP(${p}) ${proc} ${method}: reaches ${best} (reported ${before} before)`, () => {
    const r = fit(name, p, proc, method);
    assert.equal(r.ok, true, r.error);
    assert.ok(r.logLik >= best - 2e-5, `log-likelihood ${r.logLik} is below the maximum ${best}`);
    assert.ok(r.logLik <= best + 1e-3, `log-likelihood ${r.logLik} is above the independent maximum ${best}: re-check the reference`);
  });
}

test('page example data (alcohol_cvd): fits are what they were', () => {
  // values on main before the change
  const was = [[[1, 2], '1stage', 'reml', -14.995685001791013], [[1, 2], '1stage', 'ml', -10.065192674384901], [[1, 2], '2stage', 'reml', 0.15795499161506044],
    [[1, 2], '2stage', 'ml', 3.29668784979312], [[-2, 3], '1stage', 'reml', -24.054241517439827], [[-2, 3], '2stage', 'ml', 73.51854544125494]];
  for (const [p, proc, method, ll] of was) {
    const r = fit('alcohol_cvd', p, proc, method);
    assert.ok(Math.abs(r.logLik - ll) < 1e-8, `FP(${p}) ${proc} ${method}: ${r.logLik} vs ${ll}`);
  }
});
