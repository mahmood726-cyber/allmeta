// Two-stage REML on coffee_mort (3-knot spline, Greenland-Longnecker covariance, publication year as moderator).
// The likelihood is flat along the year term and BFGS stops by R's rule, so an error of 1e-11 in the starting
// value moved the coefficients by 5.6e-6 away from dosresmeta 2.2.0. The starting value is now solved to rounding.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { studiesOf, optsOf } from '../_dr_parity_check.mjs';
const D = createRequire(import.meta.url)('../../../../shared/dose-response.js');
const fixture = JSON.parse(readFileSync(new URL('../_dr_parity_fixture.json', import.meta.url), 'utf-8'));

test('coffee_mort by year: the coefficients stop where dosresmeta stops', () => {
  const ds = fixture.datasets.find((d) => d.dataset === 'coffee_mort');
  const ref = ds.fits.find((f) => f.model === 'rcs3' && f.covariance === 'gl' && f.proc === '2stage' && f.method === 'reml' && f.mod === 'year');
  const r = D.fitDR(studiesOf(ds), optsOf(ref));
  assert.ok(r.ok, r.error);
  ref.coef.forEach((b, i) => assert.ok(Math.abs(r.coef[i] - b) < 1e-8, `coefficient ${i + 1}: ${r.coef[i]}, dosresmeta ${b}`));
});
