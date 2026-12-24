// Pins for the meta4diag 2.1.1 register classes (modality and covariate handling, missing rows, empty groups) on the
// diagnostic accuracy engines. These are faults the engines do NOT show on the tested inputs. Tests only.
//   meta4diag-01  a level name that begins another (PET, PET-CT): columns matched by substring, effects summed
//   meta4diag-02  two or more covariates fail in R >= 4.3
//   meta4diag-03  a factor covariate silently becomes its integer codes; a text covariate is carried as text
//   meta4diag-04/06  rows with a missing value, studies with no diseased or no non-diseased participants
//   meta4diag-07  a covariate called mu or nu replaces the intercept column (name capture)
// The HTA engine's own faults of this class are fixed in draft PR #1823 (not repeated here).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const B = require('../../../../dta-sroc/plus-bivariate.js');
globalThis.AlmDTAPlusBivariate = B;
require('../../../../dta-sroc/plus.js');
const Plus = globalThis.AlmDTAPlus;
const F = require('../../../../HTA/src/engine/frontierMeta.js');

const base = [[40, 10, 8, 90], [35, 12, 6, 80], [50, 5, 12, 70], [22, 9, 4, 60], [61, 14, 15, 110], [30, 6, 5, 75], [44, 11, 9, 88], [18, 7, 3, 52]];
const z = [0, 1, 0, 1, 1, 0, 1, 0], age = [50, 55, 60, 65, 52, 58, 63, 70].map(a => a - 59);
const rows = base.map((r, i) => ({ TP: r[0], FN: r[1], FP: r[2], TN: r[3], x: z[i] }));
const d = base.map(r => ({ tp: r[0], fn: r[1], fp: r[2], tn: r[3] }));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);

test('dta-sroc extras: the covariate model does not depend on the order of the studies', () => {
  const a = Plus.fit(rows), b = Plus.fit(rows.slice().reverse());
  a.coef.forEach((v, i) => near(v, b.coef[i], 1e-7, 'coef ' + i));
  near(a.coef[1], -0.314005, 5e-6, 'slope of logit sensitivity');
});

test('dta-sroc bivariate engine: two covariates fit, and each coefficient stays with its own column', () => {
  const f1 = B.fit(d, { method: 'reml', X: base.map((_, i) => [1, z[i], age[i]]), covariateNames: ['(Intercept)', 'z', 'age'] });
  const f2 = B.fit(d, { method: 'reml', X: base.map((_, i) => [1, age[i], z[i]]), covariateNames: ['(Intercept)', 'age', 'z'] });
  assert.equal(f1.converged, true);
  assert.deepEqual(f1.coefTable.map(c => c.term), ['(Intercept)', 'z', 'age', '(Intercept)', 'z', 'age']);
  // order (Int, z, age) for sensitivity then FPR in f1; (Int, age, z) in f2
  [[0, 0], [1, 2], [2, 1], [3, 3], [4, 5], [5, 4]].forEach(([i, j]) => near(f1.coef[i], f2.coef[j], 2e-5, `coef ${i}/${j}`));
});

test('dta-sroc bivariate engine: a collinear design and too many covariates are refused in words', () => {
  assert.throws(() => B.fit(d, { method: 'reml', X: base.map((_, i) => [1, i, 2 * i]) }), /rank-deficient/);
  assert.throws(() => B.fit(d.slice(0, 4), { method: 'reml', X: [0, 1, 2, 3].map(i => [1, i, i * i, i * i * i]) }), /too few studies/);
});

test('dta-sroc extras: a text or missing covariate and a missing count are refused, not coded or dropped', () => {
  const msg = /complete rows with non-negative integer counts and a finite covariate/;
  assert.throws(() => Plus.fit(rows.map((r, i) => ({ ...r, x: i % 2 ? 'PET' : 'PET-CT' }))), msg);
  assert.throws(() => Plus.fit(rows.map((r, i) => (i === 1 ? { ...r, x: NaN } : r))), msg);
  assert.throws(() => Plus.fit(rows.map((r, i) => (i === 1 ? { ...r, TP: NaN } : r))), msg);
});

test('dta-sroc extras: a study with no diseased or no non-diseased participants is refused by the covariate model', () => {
  const msg = /Each study needs diseased and non-diseased participants/;
  assert.throws(() => Plus.fit(rows.map((r, i) => (i === 1 ? { ...r, TP: 0, FN: 0 } : r))), msg);
  assert.throws(() => Plus.fit(rows.map((r, i) => (i === 1 ? { ...r, FP: 0, TN: 0 } : r))), msg);
});

test('HTA networkDTA: test names with spaces, brackets and a slash are separate groups under their own names', () => {
  const names = ['CT', 'CT angiography', 'PET/CT', 'MRI (1.5T)'];
  const data = [];
  names.forEach((nm, g) => base.slice(0, 4).forEach((r, i) => data.push({ id: nm + i, test: nm, tp: r[0] + g, fn: r[1] + i, fp: r[2] + g, tn: r[3] })));
  const e = new F.DTAMetaAnalysis(), r = e.networkDTA(data);
  assert.deepEqual(Object.keys(r.testResults), names);
  assert.equal(r.rankings.length, 4);
  for (const nm of names) {
    const own = e.bivariate(data.filter(s => s.test === nm));
    assert.equal(r.testResults[nm].pooledEstimates.sensitivity.estimate, own.pooledEstimates.sensitivity.estimate, nm);
    assert.equal(r.testResults[nm].nStudies, 4);
  }
  // meta4diag reads "PET/CT" as "CT" (basename) and reports the CT estimate twice
  assert.notEqual(r.testResults['PET/CT'].pooledEstimates.sensitivity.estimate, r.testResults.CT.pooledEstimates.sensitivity.estimate);
});

test('HTA networkDTA: the result of each test does not depend on the order of the rows', () => {
  const data = base.map((r, i) => ({ id: 's' + i, test: i < 4 ? 'PET' : 'PET-CT', tp: r[0], fn: r[1], fp: r[2], tn: r[3] }));
  const e = new F.DTAMetaAnalysis(), a = e.networkDTA(data, { referenceTest: 'PET' }), b = e.networkDTA(data.slice().reverse(), { referenceTest: 'PET' });
  for (const nm of ['PET', 'PET-CT']) near(a.testResults[nm].pooledEstimates.sensitivity.estimate, b.testResults[nm].pooledEstimates.sensitivity.estimate, 1e-7, nm);
  near(a.comparisons[0].diffSensitivity.estimate, b.comparisons[0].diffSensitivity.estimate, 1e-7, 'difference');
});
