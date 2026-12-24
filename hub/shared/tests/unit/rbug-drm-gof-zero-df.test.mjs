// dose-response-ma, goodness of fit with no residual degrees of freedom (dosresmeta 2.2.0 fault register I155:
// gof reports p = 1.000 and R2 = 1 with zero degrees of freedom). The page showed "p = 1.0000" or "p = —" depending
// on rounding, and "R² 1.0000 (—)", as if the fit had been tested.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dosePage } from './helpers/rbug-drm-dose-page.mjs';

const page = dosePage();
const rows = page.exampleRows;
const CASES = [
  ['one study, one non-reference dose, linear', { data: rows.slice(0, 2).join('\n') }],
  ['one study, two non-reference doses, quadratic', { data: rows.slice(0, 3).join('\n'), shape: 'quadratic' }],
  ['two studies with one non-reference dose each, quadratic, one-stage fixed effect', { data: [rows[0], rows[1], rows[5], rows[6]].join('\n'), shape: 'quadratic', proc: '1stage', method: 'FE' }],
];

for (const [name, o] of CASES) test(`${name}: the page says that the fit cannot be tested`, () => {
  const r = page.run(o);
  assert.ok(r.last, r.messages);
  assert.equal(r.last.gof.df, 0);
  assert.ok(r.last.gof.deviance < 1e-12, `deviance ${r.last.gof.deviance}`);           // the curve passes through every point
  assert.match(r.tests, /Goodness of fit: deviance \(fixed-effect fit to all points\) D = 0\.000, df = 0: as many coefficients as non-reference points, so the curve passes through every point and its fit cannot be tested/);
  assert.match(r.tests, /Coefficient of determination R² \(adjusted\) 1\.0000 by construction \(no residual degrees of freedom; no adjusted value\)/);
  assert.doesNotMatch(r.tests, /df = 0, p/);
  assert.equal(r.last.gof.p, null, 'no p-value is exported for a test on 0 degrees of freedom');
});

test('with residual degrees of freedom the two rows are unchanged', () => {
  const r = page.run({ method: 'FE' });
  assert.match(r.tests, /Goodness of fit: deviance \(fixed-effect fit to all points\) D = 44\.527, df = 18, p = 0\.0005 Coefficient of determination R² \(adjusted\) 0\.0483 \(-0\.0045\)/);
  assert.ok(Math.abs(r.last.gof.p - 0.000485) < 5e-6); // dosresmeta gof(): D 44.5, df 18, p 0.000485, R2 0.0483, adjusted -0.00454
});
