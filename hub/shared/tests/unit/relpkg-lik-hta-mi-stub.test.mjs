// HTA engine, MissingDataMethods.multipleImputationIPD (HTA/src/engine/frontierMeta.js): the result does not
// depend on the data. DECISION NEEDED, test only: these tests fail on main and no fix is proposed here.
//
// On main:
//   _performMI            returns m unchanged copies of the data (nothing is imputed);
//   _analyzeImputedData   returns { estimate: 0.2, se: 0.05 } for every dataset;
//   _calculateFMI         returns 0.15; _assessMissingness reports "percent: 0.15" for every variable;
//   _miDiagnostics        returns { convergence: true, mixing: 'adequate' }; _miSensitivity { robust: true }.
// So every call reports a pooled estimate of 0.2 (SE 0.05), 15% missing, converged and robust.
// The class is exported and exercised by tests, but no page calls it (grep MissingDataMethods).
//
// Related-package register, metavcov row 169 (Rubin pooling with normal instead of t quantiles): the pooling
// step _rubinsRules is arithmetically right for the estimate and SE (pinned against R in
// hta-frontier-b-r-validation.test.mjs) but its 95% interval uses 1.96 whatever the number of imputations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { MissingDataMethods } = require('../../../../HTA/src/engine/frontierMeta.js');

const make = (effect) => Array.from({ length: 60 }, (_, i) => ({
  study: i < 30 ? 'S1' : 'S2', treatment: i % 2, outcome: 5 + (i % 2) * effect + (i % 5) * 0.1,
  age: 50 + (i % 20), biomarker: i % 6 === 0 ? null : (i % 5) * 0.3,
}));

test('multipleImputationIPD: two datasets with different treatment effects must not give the same pooled result (or the method must refuse)', () => {
  const md = new MissingDataMethods(), opts = { variables: ['age', 'biomarker'], m: 5 };
  let a, b;
  try { a = md.multipleImputationIPD(make(0.5), opts); b = md.multipleImputationIPD(make(-3), opts); }
  catch (e) { return; } // refusing ("not implemented") is an acceptable outcome
  assert.notEqual(a.pooledResults.estimate, b.pooledResults.estimate, `pooled estimate is ${a.pooledResults.estimate} for a treatment effect of +0.5 and of -3`);
});

test('multipleImputationIPD: the share of missing values is counted from the data (1 in 6 biomarker values missing, none for age)', () => {
  const md = new MissingDataMethods();
  let r; try { r = md.multipleImputationIPD(make(0.5), { variables: ['age', 'biomarker'], m: 5 }); } catch (e) { return; }
  assert.equal(r.missingness.biomarker.missing, 10);
  assert.ok(Math.abs(r.missingness.biomarker.percent - 10 / 60) < 1e-12 || Math.abs(r.missingness.biomarker.percent - 100 * 10 / 60) < 1e-9, 'biomarker: 10 of 60 missing (16.7%), reported ' + r.missingness.biomarker.percent);
  assert.equal(r.missingness.age.missing, 0);
  assert.equal(r.missingness.age.percent, 0, 'age has no missing value, so its share cannot be 0.15');
});

test('_rubinsRules: with 3 imputations the 95% interval uses Student t on Rubin\'s df (2.82 here), not 1.96', () => {
  // Q = 0.3, U = 0.01, B = 0.04, T = U + (1 + 1/3) B = 0.063333; r = (4/3) B / U = 5.3333;
  // df = (m - 1) (1 + 1/r)^2 = 2 * 1.1875^2 = 2.82, so the multiplier is above qt(0.975, 3) = 3.182.
  const md = new MissingDataMethods();
  const r = md._rubinsRules([0.1, 0.3, 0.5].map(q => ({ estimate: q, se: 0.1 })));
  assert.ok(Math.abs(r.estimate - 0.3) < 1e-12 && Math.abs(r.se - Math.sqrt(0.01 + (4 / 3) * 0.04)) < 1e-12, 'estimate and SE by hand');
  const multiplier = (r.ci95[1] - r.estimate) / r.se;
  assert.ok(multiplier > 3.18, `interval multiplier ${multiplier.toFixed(3)}; Student t on 2.82 df is above 3.18`);
});
