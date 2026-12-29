// dose-response-ma printed "Log-likelihood · AIC" for every likelihood fit without saying which of them can be compared
// (dosresmeta 2.2.0 fault register I157: AIC printed for two-stage fits of different outcomes; I134: the one-stage
// restricted log-likelihood leaves out a constant). The numbers equal dosresmeta's (webR, R 4.5.1) and are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dosePage } from './helpers/rbug-drm-dose-page.mjs';

const page = dosePage();
const rows = page.exampleRows;
const inKg = rows.map(l => { const p = l.split(','); p[1] = ' ' + (+p[1] / 1000); return p.join(','); }).join('\n');
const ll = o => page.run(o).last.logLik;

test('the facts: which log-likelihoods move with the dose unit (grams against kilograms, linear curve)', () => {
  // values as dosresmeta: two-stage REML 14.03415 / -20.50463, ML 17.40512 / -24.04141, fixed 14.45187 / -26.99466
  for (const [method, g, kg] of [['REML', 14.03415, -20.50463], ['ML', 17.40512, -24.04141], ['FE', 14.45187, -26.99466]]) {
    assert.ok(Math.abs(ll({ method }) - g) < 2e-4, `two-stage ${method} in g: ${ll({ method })}`);
    assert.ok(Math.abs(ll({ method, data: inKg }) - kg) < 2e-4, `two-stage ${method} in kg: ${ll({ method, data: inKg })}`);
  }
  // one-stage REML moves by exactly log(1000) per dose coefficient; one-stage ML and fixed effect do not move
  assert.ok(Math.abs(ll({ proc: '1stage', method: 'REML', data: inKg }) - ll({ proc: '1stage', method: 'REML' }) - Math.log(1000)) < 1e-4);
  for (const method of ['ML', 'FE']) assert.ok(Math.abs(ll({ proc: '1stage', method, data: inKg }) - ll({ proc: '1stage', method })) < 1e-5, `one-stage ${method}`);
  // two-stage fixed effect: linear 14.45 on 6 study slopes, quadratic 39.29 on 12 study coefficients (AIC -26.9 against -74.6);
  // one-stage fixed effect on the same 19 log relative risks: AIC 36.57 against 35.04
  const a = o => page.run(o).last.aic;
  assert.ok(Math.abs(a({ method: 'FE' }) - -26.904) < 1e-3 && Math.abs(a({ method: 'FE', shape: 'quadratic' }) - -74.579) < 1e-3);
  assert.ok(Math.abs(a({ method: 'FE', proc: '1stage' }) - 36.572) < 1e-3 && Math.abs(a({ method: 'FE', proc: '1stage', shape: 'quadratic' }) - 35.038) < 1e-3);
});

test('the page says which log-likelihood and AIC can be compared between curves, and exports it', () => {
  for (const method of ['REML', 'ML', 'FE']) for (const shape of ['linear', 'quadratic']) {
    const two = page.run({ method, shape });
    assert.match(two.tests, /Log-likelihood of the study coefficients/, `two-stage ${method}`);
    assert.match(two.tests, /changes with the unit of the dose and with the curve.*cannot be used to compare curves/);
    assert.equal(two.last.aicComparableBetweenCurves, false);
  }
  const reml = page.run({ proc: '1stage', method: 'REML' });
  assert.match(reml.tests, /restricted.*changes with the unit of the dose.*cannot be used to compare curves/); assert.equal(reml.last.aicComparableBetweenCurves, false);
  for (const method of ['ML', 'FE']) { const one = page.run({ proc: '1stage', method, shape: 'quadratic' });
    assert.match(one.tests, /Log-likelihood of the log relative risks.*can be compared between curves fitted to the same rows/); assert.equal(one.last.aicComparableBetweenCurves, true); }
  for (const method of ['MM', 'PM', 'DL']) {
    const out = page.run({ method });
    assert.ok(out.last, out.messages);
    assert.doesNotMatch(out.tests, /Log-likelihood/);
    assert.equal(out.last.aicComparableBetweenCurves, null);
  }
});

test('comparability follows the effective single-study fit and corrected covariance option', () => {
  const single = page.run({ data: rows.filter(l => l.split(',')[0] === '1').join('\n'), method: 'REML' });
  assert.ok(single.last, single.messages);
  assert.equal(single.last.approach, '1stage');
  assert.equal(single.last.method, 'FE');
  assert.equal(single.last.aicComparableBetweenCurves, true);
  assert.match(single.tests, /Log-likelihood of the log relative risks.*can be compared between curves fitted to the same rows/);
  assert.doesNotMatch(single.tests, /restricted/);
  for (const proc of ['1stage', '2stage']) {
    const out = page.run({ exact: true, proc, method: 'FE' });
    assert.ok(out.last, out.messages);
    assert.equal(out.last.covarianceReconstruction, 'corrected');
    assert.equal(out.last.aicComparableBetweenCurves, proc === '1stage');
  }
});
