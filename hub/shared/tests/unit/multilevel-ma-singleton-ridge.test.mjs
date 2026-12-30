// One effect per cluster: compare identifiable quantities, never an arbitrary split.
// Reference: multilevel-ma/validate/singleton-ridge.R (metafor::rma.uni and rma.mv).
// Fail-first mode deliberately omits the within component from the reported total:
// MULTILEVEL_RIDGE_MUTATION=omit-within node --test this-file (set env per shell).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const html = fs.readFileSync(path.join(root, 'multilevel-ma/index.html'), 'utf8');
assert.match(html, /<script src="\.\.\/shared\/multilevel-reml\.js"><\/script>/);
const engine = require(path.join(root, 'shared/multilevel-reml.js'));
const ref = JSON.parse(fs.readFileSync(path.join(root, 'multilevel-ma/validate/singleton-ridge.json'), 'utf8'));
const cases = [
  { id: 'equal_variances', y: [-1, 0, 2, 3], v: [0.1, 0.1, 0.1, 0.1] },
  { id: 'unequal_variances', y: [-0.8, 0.1, 0.7, 1.5], v: [0.04, 0.09, 0.16, 0.25] },
  { id: 'zero_heterogeneity', y: [0.2, 0.2, 0.2], v: [0.02, 0.06, 0.1] },
];
const tolerance = 1e-6; // Absolute, including optimizer output; no relaxation.
const mutation = process.env.MULTILEVEL_RIDGE_MUTATION;
assert.ok(!mutation || mutation === 'omit-within', 'unknown mutation mode');
function close(actual, expected, label) {
  assert.ok(Number.isFinite(actual) && Number.isFinite(expected) &&
    Math.abs(actual - expected) <= tolerance,
  `${label}: page=${actual}, R=${expected}, absolute error=${Math.abs(actual - expected)}, tolerance=${tolerance}`);
}
test('reference provenance and explicit synthetic inputs', () => {
  assert.match(ref.provenance.R, /^R version /);
  for (const p of ['metafor', 'jsonlite']) assert.ok(ref.provenance.packages[p]);
  assert.equal(ref.provenance.tolerance_absolute, tolerance);
  assert.deepEqual(ref.cases.map(({ id, y, v }) => ({ id, y, v })), cases);
});
for (const c of cases) test(`singleton REML ridge: ${c.id}`, () => {
  const reference = ref.cases.find(r => r.id === c.id);
  assert.deepEqual(Object.keys(reference.fits), ['univariate', 'between_only', 'within_only', 'midpoint']);
  const actual = engine.fit(c.y.map((y, i) => ({ y, v: c.v[i], cluster: `synthetic-${i}` })));
  assert.equal(actual.nClusters, c.y.length);
  assert.equal(actual.k, c.y.length);
  for (const key of ['sigma2Between', 'sigma2Within']) assert.ok(Number.isFinite(actual[key]) && actual[key] >= 0);
  actual.tau2 = actual.sigma2Between + (mutation ? 0 : actual.sigma2Within);
  for (const [allocation, expected] of Object.entries(reference.fits)) {
    for (const key of ['tau2', 'mu', 'se', 'logLik']) {
      close(expected[key], reference.fits.univariate[key], `${c.id}/${allocation}/${key} R ridge`);
      close(actual[key], expected[key], `${c.id}/${allocation}/${key}`);
    }
  }
});
