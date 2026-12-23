'use strict';
// node --test IPD-Meta-Pro/dev/tests/stratified_cox_ties_module.test.cjs
// dev/modules/ is the authoritative source of ipd-meta-pro.html (dev/build.py). The Efron-ties fix to
// FrailtySurvival.fitStratifiedCox must live in the module, otherwise the next `build.py build` silently reverts it.
// Same reference as IPD-Meta-Pro/tests/stratified_cox_ties.test.cjs (base-R stratified partial likelihood).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'modules', '02_27_frailty-survival.js'), 'utf8');
const sb = { window: {}, console };
vm.createContext(sb);
vm.runInContext(src + '\nthis.FrailtySurvival = FrailtySurvival;', sb);
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'tests', 'stratified_cox_reference.json'), 'utf8'));
const rowsOf = (c) => c.time.map((t, i) => ({ study: c.study[i], trt: c.trt[i], age: c.age[i] - 60, time: t, event: c.status[i] }));
function fit(rows, covs) { sb.__rows = rows; return vm.runInContext(`FrailtySurvival.fitStratifiedCox(__rows,'time','event','trt','study',${covs})`, sb); }
for (const c of cases) for (const f of c.fits.filter(x => x.ties === 'efron')) {
  test(`module: stratified Cox, ${c.id}, ${f.model}: Efron ties as in coxph`, () => {
    const r = fit(rowsOf(c), f.model === 'trt' ? '[]' : "['age']");
    assert.ok(!r.error, r.error);
    assert.ok(Math.abs(r.treatment.beta - f.beta[0]) < 1e-6, `log HR ${r.treatment.beta} vs R ${f.beta[0]}`);
    assert.ok(Math.abs(r.treatment.se - f.se[0]) < 1e-6, `se ${r.treatment.se} vs R ${f.se[0]}`);
  });
}
test('module: the answer does not depend on the order of tied rows', () => {
  const rows = rowsOf(cases.find(x => x.id === 'integer-times'));
  const a = fit(rows, '[]').treatment.beta, b = fit(rows.slice().reverse(), '[]').treatment.beta;
  assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
});
