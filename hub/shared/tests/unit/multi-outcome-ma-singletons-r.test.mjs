// K=3, one-outcome-only studies: fresh R reference in the adjacent .R/.json.
// Absolute tolerance 1e-6 for mu, 2e-6 for the variance-dependent outputs (see below); normal (z) CIs, no HKSJ or PI.
// Fail-first: MULTI_OUTCOME_DROP_SINGLETONS=1 mutates only an in-memory engine copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const engineURL = new URL('../../../../shared/multi-outcome-ma.js', import.meta.url);
const require = createRequire(engineURL);
const reference = JSON.parse(readFileSync(new URL('./multi-outcome-ma-singletons-r.json', import.meta.url), 'utf8'));
const html = readFileSync(new URL('../../../../multi-outcome-ma/index.html', import.meta.url), 'utf8');
assert.match(html, /<script src="\.\.\/shared\/multi-outcome-ma\.js"><\/script>/);
let engine;
if (process.env.MULTI_OUTCOME_DROP_SINGLETONS === '1') {
  const source = readFileSync(engineURL, 'utf8');
  const target = 'if (isFinite(yi[k])) idx.push(k);';
  assert.equal(source.split(target).length, 2, 'mutation must have exactly one target');
  const context = { module: { exports: {} }, require };
  vm.runInNewContext(source.replace(target, target + '\n    if (idx.length === 1) return [];'), context);
  engine = context.module.exports;
} else {
  engine = require('./multi-outcome-ma.js');
}

const base = [
  [-0.4, -0.2, 0.2], [0.6, -0.2, 0.2], [-0.4, 0.8, 0.2], [0.6, 0.8, 0.2],
  [-0.4, -0.2, 1.2], [0.6, -0.2, 1.2], [-0.4, 0.8, 1.2], [0.6, 0.8, 1.2],
];
const singletons = [[1.0, null, null], [null, -0.5, null], [null, null, 1.5]];
const se = [0.12, 0.18, 0.15], rho = 0.35;
// Sigma_RE and the quantities that follow from it (cov, se, ci_lo, ci_hi): 2e-6, because R's own REML answer moves by 1.1e-7 to 2.8e-6 between optimizers (BFGS, Nelder-Mead, nlminb, nlm) on these
// inputs; the page's restricted log-likelihood is higher than the R BFGS reference by about 1.3e-10 in all three cases. See the README note.
const tolerances = { Sigma_RE: 2e-6, cov: 2e-6, se: 2e-6, ci_lo: 2e-6, ci_hi: 2e-6 }, defaultTolerance = 1e-6;
assert.equal(reference.cases.length, 3);

for (const [index, singleton] of singletons.entries()) {
  test(`K=3 REML retains only_outcome_${index + 1}: means, SEs, both covariance matrices and CIs vs R`, () => {
    const ref = reference.cases[index];
    const inputs = [...base, singleton].map(y => ({ y, se: y.map((v, j) => v === null ? null : se[j]) }));
    assert.equal(ref.name, `only_outcome_${index + 1}`);
    assert.equal(ref.K, 3);
    assert.equal(ref.observed, 25);
    assert.equal(ref.rho_within, rho);
    assert.deepEqual(ref.studies, inputs, 'R and Node must use identical explicit synthetic inputs');
    const studies = inputs.map(s => {
      const y = s.y.map(v => v ?? NaN), se = s.se.map(v => v ?? NaN);
      const V = se.map((a, i) => se.map((b, j) => a * b * (i === j ? 1 : rho)));
      return { y, se, V };
    });
    const result = engine.fitKvariate(studies, 3);
    assert.equal(result.ok, true);
    assert.equal(result.K, 3);
    assert.equal(result.k_studies, 9);
    let maxError = 0;
    function compare(actual, expected, path, tolerance = defaultTolerance) {
      if (Array.isArray(expected)) {
        assert.ok(Array.isArray(actual), path);
        assert.equal(actual.length, expected.length, path);
        expected.forEach((v, j) => compare(actual[j], v, `${path}[${j}]`, tolerance));
      } else {
        const error = Math.abs(actual - expected);
        assert.ok(Number.isFinite(actual) && Number.isFinite(expected) && error <= tolerance,
          `${ref.name} ${path}: page=${actual}, R=${expected}, abs_error=${error}, tolerance=${tolerance}`);
        maxError = Math.max(maxError, error);
      }
    }
    for (const field of ['mu', 'se', 'cov', 'Sigma_RE', 'ci_lo', 'ci_hi']) compare(result[field], ref[field], field, tolerances[field] ?? defaultTolerance);
    console.log(`${ref.name}: max_abs_error=${maxError}`);
  });
}
