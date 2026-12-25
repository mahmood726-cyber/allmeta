// dosresmeta register I065: a study whose doses do not vary stops the two-stage fit with
// "singular matrix 'a' in solve". shared/dose-response.js stopped the same way with
// "singular matrix in least squares (rank-deficient design)", naming no study. The refusal stays (such a
// study has no curve of its own); it now names the study and the ways out. No number changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL('../../../../shared/dose-response.js', import.meta.url), 'utf8'), context);
const DR = context.AlmDoseResponse;
const row = (dose, cases, n, logrr, se) => ({ dose, cases, n, logrr, se, type: 'cc' });
const A = { id: 'A', rows: [row(0, 126, 414, 0, null), row(9.06, 61, 261, -0.223144, 0.223338), row(27, 69, 228, -0.0001, 0.233752), row(45, 22, 44, 0.530628, 0.376514)] };
const B = { id: 'B', rows: [row(0, 77, 258, 0, null), row(16.05, 88, 413, -0.430783, 0.221305), row(46.425, 24, 202, -1.07881, 0.297565), row(77.16, 13, 64, -0.616186, 0.387079)] };
const doses = (d) => ({ id: 'Flat', rows: [row(d[0], 83, 208, 0, null), row(d[1], 46, 175, -0.579818, 0.317147), row(d[2], 17, 58, -0.562119, 0.418614), row(d[3], 4, 11, 0.615186, 0.909101)] });

test('I065 linear: a study whose doses all equal its reference dose is named', () => {
  for (const covariance of ['gl', 'h', 'indep']) for (const method of ['reml', 'ml', 'mm', 'fixed']) {
    const r = DR.fitDR([A, doses([5, 5, 5, 5]), B], { covariance, method });
    assert.equal(r.ok, false);
    assert.match(r.error, /^study Flat: its doses cannot separate the 1 dose term of this curve/);
    assert.match(r.error, /reference dose 5/); assert.match(r.error, /one-stage approach/);
  }
});

test('I065 quadratic and spline: too few different doses in one study is named', () => {
  // three non-reference rows at one dose: a slope can be fitted, a quadratic cannot
  const one = doses([0, 8, 8, 8]);
  assert.equal(DR.fitDR([A, one, B], { method: 'fixed' }).ok, true);
  for (const model of ['quadratic', 'rcs']) {
    const r = DR.fitDR([A, one, B], { model, knots: [0, 10, 40], method: 'fixed' });
    assert.equal(r.ok, false); assert.match(r.error, /^study Flat: its doses cannot separate the 2 dose terms/);
  }
});

test('I065 the one-stage approach fits the same data, and the uninformative study changes nothing', () => {
  // a study with no dose contrast has a zero design row: exact GLS gives it no weight
  const withFlat = DR.fitDR([A, doses([5, 5, 5, 5]), B], { proc: '1stage', method: 'fixed' }), without = DR.fitDR([A, B], { proc: '1stage', method: 'fixed' });
  assert.equal(withFlat.ok, true, withFlat.error);
  assert.ok(Math.abs(withFlat.coef[0] - without.coef[0]) < 1e-15); assert.ok(Math.abs(withFlat.vcov[0][0] - without.vcov[0][0]) < 1e-18);
});

test('control: the order of the rows and of the studies does not change which study is named', () => {
  const flat = doses([5, 5, 5, 5]); flat.rows.reverse();
  assert.match(DR.fitDR([B, flat, A], {}).error, /^study Flat: /);
  assert.equal(DR.fitDR([A, B], {}).ok, true);
});
