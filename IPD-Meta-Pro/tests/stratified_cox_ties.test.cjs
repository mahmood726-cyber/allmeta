'use strict';
// node --test IPD-Meta-Pro/tests/stratified_cox_ties.test.cjs
// FrailtySurvival.fitStratifiedCox says it is survival::coxph(Surv(time, event) ~ treatment + strata(study)). coxph
// handles tied event times with the Efron correction. The page added each tied row to the risk set one at a time, so its
// answer depended on the order in which tied rows were entered and matched neither Efron nor Breslow (integer times,
// 4 studies x 50 patients: log HR -0.3717 on the page, -0.3754 Efron, -0.3685 Breslow). Reference:
// stratified_cox_reference.R, a base-R stratified partial likelihood (both tie rules, BFGS + numerical Hessian, no
// survival package in the bundled WebR) -> stratified_cox_reference.json.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadPage } = require('../dev/tests/p60_page_loader.cjs');
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'stratified_cox_reference.json'), 'utf8'));
const page = loadPage(path.join(__dirname, '..', 'ipd-meta-pro.html'));
const rowsOf = (c) => c.time.map((t, i) => ({ study: c.study[i], trt: c.trt[i], age: c.age[i] - 60, time: t, event: c.status[i] }));
function fit(rows, covs) { page.sandbox.__rows = rows; return page.run(`FrailtySurvival.fitStratifiedCox(__rows,'time','event','trt','study',${covs})`); }
for (const c of cases) for (const f of c.fits.filter(x => x.ties === 'efron')) {
  test(`stratified Cox, ${c.id}, ${f.model}: Efron ties as in coxph`, () => {
    const r = fit(rowsOf(c), f.model === 'trt' ? '[]' : "['age']");
    assert.ok(!r.error, r.error);
    assert.ok(Math.abs(r.treatment.beta - f.beta[0]) < 1e-6, `log HR ${r.treatment.beta} vs R ${f.beta[0]}`);
    assert.ok(Math.abs(r.treatment.se - f.se[0]) < 1e-6, `se ${r.treatment.se} vs R ${f.se[0]}`);
    if (f.model !== 'trt') { assert.ok(Math.abs(r.covariates[0].beta - f.beta[1]) < 1e-6, 'age beta'); assert.ok(Math.abs(r.covariates[0].se - f.se[1]) < 1e-6, 'age se'); }
  });
}
test('the answer does not depend on the order of tied rows', () => {
  const c = cases.find(x => x.id === 'integer-times'), rows = rowsOf(c);
  const a = fit(rows, '[]').treatment.beta, b = fit(rows.slice().reverse(), '[]').treatment.beta;
  assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
});
