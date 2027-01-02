import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../../../../shared/tau2-extra.js');

// tau2GENQM searched in absolute units: first bracket [0, 1], stop at a width of 1e-12. For an outcome measured in
// small units every data set therefore returned the same number, 2^-41 = 4.547e-13, whatever the data (found by the
// random-data check of 1 Jan 2027: 12 of 12 small-unit sets). GENQM must follow the unit: y*c gives tau2*c^2.
// R: metafor 4.8-0 rma(yi, vi, method = "GENQM", weights = 1/vi, control = list(tol = 1e-13)) on dat.bcg = 0.382809496481085.
const y = [-0.889311333920205449,-1.585388657201430629,-1.348073148299693269,-1.441551190021305384,-0.217547322211295580,-0.786115585818863982,-1.620898223598391752, 0.011952333523840508,-0.469417648738149396,-1.371344803472784424,-0.339358828338390595, 0.445913400571378737,-0.017313948216879815];
const v = [0.3255847650039613295,0.1945811213981438470,0.4153679653679653860,0.0200100319022475728,0.0512101721696308632,0.0069056184559087574,0.2230172475723151693,0.0039615792978177295,0.0564342104632489655,0.0730247936130289099,0.0124122139715597199,0.5325058452001527609,0.0714046596839862935];
const R = 0.382809496481085;

test('GENQM equals R at the original scale', () => {
  assert.ok(Math.abs(E.tau2GENQM(y, v) - R) < 1e-8 * R, String(E.tau2GENQM(y, v)));
});
for (const c of [1e-6, 1e-3, 1e3]) {
  test(`GENQM follows the unit of the outcome (y*${c} gives tau2*${c}^2)`, () => {
    const got = E.tau2GENQM(y.map((x) => x * c), v.map((x) => x * c * c));
    assert.ok(Math.abs(got - R * c * c) < 1e-8 * R * c * c, `${got} vs ${R * c * c}`);
  });
}
test('two different small-unit data sets do not return one and the same value', () => {
  const a = E.tau2GENQM(y.map((x) => x * 1e-6), v.map((x) => x * 1e-12));
  const b = E.tau2GENQM(y.map((x) => x * 2e-6), v.map((x) => x * 4e-12));
  assert.ok(Math.abs(b / a - 4) < 1e-6, `${a} ${b}`);
});
