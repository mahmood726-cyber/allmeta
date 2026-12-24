// mixmeta 1.2.2 register rows 14, 15 and 33 on dose-response-ma (engine shared/dose-response.js, a port of
// dosresmeta 2.2.0 / mixmeta).
//  14  REML on a saturated model returns its starting value 0.001 as tau2, "converged", no warning.
//  15  method of moments on a saturated model returns a meaningless tau2.
//  33  collinear predictors stop the fit with an opaque message.
// On main the page showed, for 2 studies with a covariate (meta-regression, linear, two-stage REML):
//   "Between-study variance tau2 0.001 (tau = 0.03162)", SE of the slope 0.07157 (0.01104 with tau2 = 0),
//   "I2 (from Q) 100.0%" with Q = 0.000 on 0 df; method of moments showed tau2 1.490e-8.
// dosresmeta 2.2.0 in R (webR, R 4.5.1) prints the same: Psi 0.001, converged TRUE, 0 warnings.
// A covariate with the same value in every study gave "Cannot read properties of null (reading 'length')".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const html = read('dose-response-ma/index.html');
const ctx = createContext({});
runInContext(read('shared/dose-response.js'), ctx);
const DR = ctx.AlmDoseResponse;

// The page's own example (6 studies), parsed from the page.
const lines = Function('return ' + html.match(/var EXAMPLE = (\[[\s\S]*?\])\.join/)[1])();
const studies = [];
for (const l of lines) {
  if (l[0] === '#') continue;
  const p = l.split(',').map((x) => x.trim());
  let s = studies.find((x) => x.id === p[0]);
  if (!s) { s = { id: p[0], rows: [] }; studies.push(s); }
  s.rows.push({ dose: +p[1], cases: +p[2], n: +p[3], logrr: +p[4], se: p[5] === '' ? null : +p[5], type: p[6] });
}
const withMod = (st, m) => st.map((s, i) => ({ ...s, mod: m[i] }));
const two = withMod(studies.slice(0, 2), [1, 2]);

test('page example has 6 studies', () => assert.equal(studies.length, 6));

for (const method of ['reml', 'ml', 'mm']) {
  for (const model of ['linear', 'quadratic']) {
    test(`2 studies + covariate, ${model}, ${method}: refused, no start value shown as tau2`, () => {
      const r = DR.fitDR(two, { model, proc: '2stage', method, mod: true });
      assert.equal(r.ok, false, 'fit must be refused; got Psi ' + JSON.stringify(r.Psi));
      assert.match(r.error, /at least 3 studies/);
      assert.match(r.error, /between-study variance cannot be estimated/);
      assert.equal(r.Psi, undefined);
    });
  }
}

test('2 studies + covariate, fixed effect: fitted exactly, I2 not defined on 0 df (was 100%)', () => {
  const r = DR.fitDR(two, { model: 'linear', proc: '2stage', method: 'fixed', mod: true });
  assert.equal(r.ok, true, r.error);
  // dosresmeta 2.2.0 (webR): coef 0.034568 -0.023733, se 0.01104 0.006656
  assert.ok(Math.abs(r.coef[0] - 0.034568) < 5e-7 && Math.abs(r.coef[1] + 0.023733) < 5e-7, 'coef ' + r.coef);
  assert.ok(Math.abs(Math.sqrt(r.vcov[0][0]) - 0.01104) < 5e-6 && Math.abs(Math.sqrt(r.vcov[1][1]) - 0.006656) < 5e-7);
  assert.equal(r.qtest.df[0], 0);
  assert.ok(r.qtest.Q[0] < 1e-20);
  assert.equal(r.I2, null);
});

test('3 studies + covariate still fit (REML, ML, MM) with a finite tau2 that is not the start value', () => {
  const three = withMod(studies.slice(0, 3), [1, 2, 4]);
  for (const method of ['reml', 'ml', 'mm']) {
    const r = DR.fitDR(three, { model: 'linear', proc: '2stage', method, mod: true });
    assert.equal(r.ok, true, method + ': ' + r.error);
    assert.notEqual(r.Psi[0][0], 0.001);
    assert.equal(r.qtest.df[0], 1);
  }
  // REML and method of moments agree here (one residual degree of freedom): tau2 = 9.47e-5
  const reml = DR.fitDR(three, { model: 'linear', proc: '2stage', method: 'reml', mod: true });
  assert.ok(Math.abs(reml.Psi[0][0] - 9.473e-5) < 5e-8, 'tau2 ' + reml.Psi[0][0]);
});

for (const method of ['reml', 'ml', 'mm', 'fixed']) {
  test(`covariate with one value in every study, ${method}: refused with the reason, not a TypeError`, () => {
    let r;
    assert.doesNotThrow(() => { r = DR.fitDR(withMod(studies, [3, 3, 3, 3, 3, 3]), { model: 'linear', proc: '2stage', method, mod: true }); });
    assert.equal(r.ok, false);
    assert.match(r.error, /covariate that differs between studies/);
  });
}

test('the default example and its meta-regression on a varying covariate are unchanged', () => {
  const r = DR.fitDR(studies, { model: 'linear', proc: '2stage', method: 'reml' });
  assert.ok(Math.abs(r.coef[0] + 0.004365416608587985) < 1e-12, 'slope ' + r.coef[0]);   // page headline: -0.004365
  assert.ok(Math.abs(r.logLik - 14.03415) < 5e-6);
  assert.ok(r.I2 > 0 && r.I2 < 100);
  const m = DR.fitDR(withMod(studies, [0, 0, 0, 0, 0, 9]), { model: 'linear', proc: '2stage', method: 'reml', mod: true });
  assert.equal(m.ok, true);
  assert.ok(Math.abs(m.logLik - 10.842546173588984) < 1e-9);
});

test('page: a Q test on 0 degrees of freedom shows no p-value, and an undefined I2 is said to be undefined', () => {
  assert.match(html, /not testable \(0 degrees of freedom\)/);
  assert.match(html, /r\.I2 == null \? "not defined \(0 degrees of freedom\)"/);
});
