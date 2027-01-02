// shared/selmodel.js fit(): the same fit in every unit of the effects, equal to metafor 4.8-0 selmodel(type="stepfun",
// steps=0.025) on an REML start, best of a multi-start (optim / nlminb / Nelder-Mead, delta.init 1, 0.2, 4, 0.05).
// Before: the search used an absolute simplex step (0.3), an absolute tau^2 start floor (1e-6) and an absolute Hessian
// step floor (1e-4), so small-unit data could stop at tau^2 = 0 with a lower likelihood.
// Scripts and R output: hard-checks/round4-doseresponse-2027-01-01/ (sel2.R, sel_R.log).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.window = globalThis;
require('../../../../shared/selmodel.js');
const SM = globalThis.AlmSelModel;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, msg + ': ' + a + ' vs ' + b);
const fit = (y, v, c) => SM.fit(y.map((x) => x * c), v.map((x) => x * c * c), { steps: [0.025], method: 'REML' });

const yi = [0.2123, -0.0961, 0.8336, 0.4608, 0.801, -0.1904, -0.2452, -0.1302, 0.3787, 0.0879, 0.03, -0.328];
const vi = [0.012737, 0.145025, 0.191657, 0.195726, 0.229271, 0.047632, 0.22673, 0.10665, 0.079247, 0.035131, 0.009763, 0.096805];

test('twelve studies: metafor values in five units', () => {
  for (const c of [1, 0.1, 0.01, 1e-4, 1000]) {
    const r = fit(yi, vi, c);
    near(r.mu / c, 0.187587645, 2e-6, 'mu x ' + c); near(r.se / c, 0.19411, 2e-5, 'SE x ' + c);
    near(r.tau2 / c / c, 0.0162118, 2e-6, 'tau2 x ' + c); near(r.LRT, 2.176956, 2e-5, 'LRT x ' + c); near(r.LRTp, 0.140091, 2e-6, 'p x ' + c);
    near(r.unadjusted.mu / c, SM.fit(yi, vi, { steps: [0.025], method: 'REML' }).unadjusted.mu, 1e-9, 'unadjusted mu x ' + c);
  }
});

test('dat.chiarito2020::001 as entered: the higher maximum (metafor multi-start), not tau2 = 0', () => {
  const corpus = JSON.parse(readFileSync(new URL('../../../../limit-ma/validate/corpus/corpus.json', import.meta.url), 'utf8'));
  const d = corpus.find((x) => x.id === 'dat.chiarito2020::001');
  const r = SM.fit(d.te, d.se.map((s) => s * s), { steps: [0.025], method: 'REML' });
  near(r.mu, 0.000480869, 5e-6, 'mu'); near(r.tau2, 0.029162, 5e-6, 'tau2'); near(r.se, 0.230588, 5e-5, 'SE');
  near(r.LRT, 0.154554, 5e-5, 'LRT'); near(r.LRTp, 0.694221, 5e-5, 'p');
});

test('a data set with no positive variance is passed through unscaled', () => {
  const r = SM.fit([0.1, 0.2, 0.3, 0.4], [0.01, 0.02, 0.03, 0.04], { steps: [0.025], method: 'REML' });
  assert.ok(r.unit > 0 && isFinite(r.unit));
});
