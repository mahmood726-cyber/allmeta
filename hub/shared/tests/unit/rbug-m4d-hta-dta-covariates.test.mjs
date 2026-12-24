// HTA frontierMeta.js DTAMetaAnalysis: options that were accepted and not used.
// Class from the meta4diag 2.1.1 register (covariate and modality handling; wishart.par accepted and ignored):
//  * bivariate(data, { covariates }) and hsroc(data, { covariates }) never used the covariates, and a non-empty list
//    also moved the call from the REML fit (as mada::reitsma) to the unweighted moment fallback, with no message:
//    same data, sensitivity interval 0.736 to 0.856 without the option and 0.620 to 0.912 with it.
//  * networkDTA(data, { referenceTest }) with a name that is not in the data ("pet" for "PET") failed with
//    "Cannot read properties of undefined (reading 'pooledEstimates')".
// The page (HTA advancedUI.js) never passes covariates; it does pass the typed reference test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const F = require('../../../../HTA/src/engine/frontierMeta.js');
const rows = [[40, 10, 8, 90], [35, 12, 6, 80], [50, 5, 12, 70], [22, 9, 4, 60], [61, 14, 15, 110], [30, 6, 5, 75]]
  .map((r, i) => ({ id: 's' + i, test: i < 3 ? 'PET' : 'PET-CT', tp: r[0], fn: r[1], fp: r[2], tn: r[3], age: 50 + i }));

test('bivariate and hsroc: a covariate list is refused in words, not ignored', () => {
  const e = new F.DTAMetaAnalysis();
  assert.throws(() => e.bivariate(rows, { covariates: ['age'] }), /does not adjust for covariates/);
  assert.throws(() => e.hsroc(rows, { covariates: ['age'] }), /does not adjust for covariates/);
});

test('bivariate and hsroc: no covariates, an empty list and the fallback switch still give the same fits as before', () => {
  const e = new F.DTAMetaAnalysis();
  const a = e.bivariate(rows), b = e.bivariate(rows, { covariates: [] });
  assert.match(a.estimator, /REML/);
  assert.equal(a.pooledEstimates.sensitivity.estimate, b.pooledEstimates.sensitivity.estimate);
  assert.ok(Math.abs(a.pooledEstimates.sensitivity.estimate - 0.8027710351488965) < 1e-9);
  assert.ok(Math.abs(a.pooledEstimates.sensitivity.ci95[0] - 0.7358510011170389) < 1e-9);
  const m = e.bivariate(rows, { momentsOnly: true });           // the documented fallback for fewer than four studies
  assert.ok(Math.abs(m.pooledEstimates.sensitivity.estimate - 0.8038708775647763) < 1e-9);
  assert.match(e.hsroc(rows).estimator, /REML/);
});

test('networkDTA: a reference test that is not in the data is refused by name', () => {
  const e = new F.DTAMetaAnalysis();
  assert.throws(() => e.networkDTA(rows, { referenceTest: 'pet' }), /Reference test "pet" is not one of the tests in the data \(PET, PET-CT\)/);
  const r = e.networkDTA(rows, { referenceTest: 'PET-CT' });
  assert.equal(r.reference, 'PET-CT');
  assert.equal(r.comparisons.length, 1);
  assert.equal(r.comparisons[0].comparison, 'PET vs PET-CT');
});

test('networkDTA: a test whose name starts with the name of another is kept apart (meta4diag sums PET and PET-CT)', () => {
  const e = new F.DTAMetaAnalysis();
  const r = e.networkDTA(rows);
  assert.deepEqual(Object.keys(r.testResults), ['PET', 'PET-CT']);
  const pet = e.bivariate(rows.slice(0, 3)), petct = e.bivariate(rows.slice(3));
  assert.equal(r.testResults.PET.pooledEstimates.sensitivity.estimate, pet.pooledEstimates.sensitivity.estimate);
  assert.equal(r.testResults['PET-CT'].pooledEstimates.sensitivity.estimate, petct.pooledEstimates.sensitivity.estimate);
  assert.equal(r.testResults.PET.nStudies, 3);
});
