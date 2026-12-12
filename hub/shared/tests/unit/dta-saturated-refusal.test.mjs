import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// A fit with no more studies than regression coefficients per outcome (k <= p) has no residual information for the
// between-study covariance. main refuses every such fit (its gates were k < 4 and k <= p + 1); this branch fitted
// them and returned numbers that are numerical residue. They must be refused again, with a reason, for every
// estimator. Fits that main accepts must keep main's numbers exactly.
const require = createRequire(import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');
const METHODS = ['reml', 'ml', 'fixed', 'mm', 'vc'];
const rows = a => a.map(([tp, fp, fn, tn]) => ({ tp, fp, fn, tn }));
const refused = (fn, re) => assert.throws(fn, e => e.name === 'DTAError' && re.test(e.message), 'the fit must be refused with a reason');

// The page's own design construction (dta-sroc/index.html designFor), so the saturated case is built as the page builds it.
const html = readFileSync(new URL('../../../../dta-sroc/index.html', import.meta.url), 'utf8');
const from = html.indexOf('const COV_DECIMAL'), to = html.indexOf('function analyse', from);
assert.ok(from > 0 && to > from, 'designFor not found in dta-sroc/index.html');
const designFor = new Function(html.slice(from, to) + '\nreturn designFor;')();

const SAT = rows([[80, 12, 20, 138], [60, 14, 19, 105], [115, 22, 37, 205]]);

test('saturated meta-regression (3 studies, 3-level covariate) is refused by every estimator, never fitted', () => {
  const d = designFor(SAT.map((r, i) => ({ label: 'S' + (i + 1), cov: 'ABC'[i] })));
  assert.deepEqual(d.X, [[1, 0, 0], [1, 1, 0], [1, 0, 1]]);
  for (const method of METHODS)
    refused(() => B.fit(SAT, { method, X: d.X, covariateNames: d.names }), /too few studies for this many covariates/);
});

test('saturated meta-regression with a numeric covariate (2 studies, intercept + slope) is refused', () => {
  for (const method of METHODS)
    refused(() => B.fit(SAT.slice(0, 2), { method, X: [[1, 0], [1, 1]] }), /too few studies for this many covariates/);
});

test('a single study is refused by every estimator: no summary point, SROC curve or AUC is returned', () => {
  for (const one of [rows([[57, 131, 87, 239]]), SAT.slice(0, 1)])
    for (const method of METHODS)
      refused(() => B.fit(one, { method }), /needs at least 2 studies \(got k=1\)/);
});

test('fits that main accepts keep main\'s numbers exactly', () => {
  // Values printed by origin/main's shared/dta-bivariate.js (fcd39b3c) for the same inputs.
  const R = rows([[80, 12, 20, 138], [60, 14, 19, 105], [115, 22, 37, 205], [50, 6, 9, 95], [70, 30, 25, 160]]);
  const X = [[1, 0], [1, 1], [1, 0], [1, 1], [1, 0]];
  const MAIN = JSON.parse(readFileSync(new URL('./dta-main-reference.json', import.meta.url), 'utf8'));
  for (const method of METHODS) {
    const a = B.fit(R.slice(0, 4), { method });
    assert.deepEqual([a.muLogitSe, a.muLogitFPR, a.vcov[0][0], a.vcov[1][1], a.Psi[0][0], a.Psi[0][1], a.Psi[1][1], a.logLik, a.auc && a.auc.rg[0]],
      MAIN['k4 ' + method], 'k = 4, ' + method);
    const b = B.fit(R, { method, X });
    assert.deepEqual(b.coefTable.map(c => c.estimate).concat(b.coefTable.map(c => c.se), [b.logLik]), MAIN['k5p2 ' + method], 'k = 5 meta-regression, ' + method);
  }
});
