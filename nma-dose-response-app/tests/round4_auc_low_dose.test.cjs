'use strict';
// The area under a fitted curve must equal its integral also when the curve rises within a small part of the dose range:
// an Emax curve whose ED50 is a small fraction of the range (the fit's lower limit is 1% of the lowest dose) and a Hill curve
// with slope below 1 (unbounded gradient at dose 0). 400 equal Simpson panels were off by 2.7e-4 and 7e-5 of the area there,
// which changes the last digit the summary table shows (-3.878 for -3.879). Reference: the closed form for Emax,
// emax (D - ED50 log(1 + D / ED50)), and a fine integral for Hill (R check round four, 1 Jan 2027).
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./limitations-helper.cjs');
const area = async (fit, maxDose) => {
  const p = await load(), api = p.ctx.__p61;
  api.state.freeBaseline = false; api.state.treatments = ['A']; api.state.tau2ByTreatment = {};
  api.state.data = [{ treatment: 'A', dose: maxDose, value: 1, weight: 1 }];
  return { auc: api.computeStats({ A: fit }, { minDose: 0, maxDose }, maxDose / 2, null).find(Boolean).auc, predict: (d) => api.predictModel(fit, d) };
};
test('Emax with ED50 at 1/2000 of the dose range: area equals the closed form', async () => {
  const fit = { model: 'emax', e0: 0, emax: -0.09735, ed50: 0.02, n: 3, k: 2, sse: 1, rmse: 1, df: 1 };
  const { auc } = await area(fit, 40), exact = fit.emax * (40 - fit.ed50 * Math.log(1 + 40 / fit.ed50));
  assert.ok(Math.abs(auc - exact) < 1e-6 * Math.abs(exact), `auc ${auc} vs ${exact}`);
});
test('Hill with slope 0.364: area equals a fine integral', async () => {
  const fit = { model: 'hill', e0: 0, emax: 2.5, ed50: 300, hill: 0.364, n: 4, k: 3, sse: 1, rmse: 1, df: 1 };
  const { auc, predict } = await area(fit, 80);
  let ref = 0; const n = 400000;   // substitution dose = 80 u^6 keeps the integrand smooth at 0
  for (let i = 1; i <= n; i++) { const u = i / n; ref += (i === n ? 1 : i % 2 ? 4 : 2) * predict(80 * u ** 6) * 480 * u ** 5; }
  ref /= 3 * n;
  assert.ok(Math.abs(auc - ref) < 2e-6 * Math.abs(ref), `auc ${auc} vs ${ref}`);
});
test('an ordinary curve is unchanged: log-linear area to 1e-9 of the closed form', async () => {
  const fit = { model: 'log_linear', e0: 0, slope: 0.35, shift: 2.5, n: 3, k: 1, sse: 1, rmse: 1, df: 2 };
  const { auc } = await area(fit, 35), exact = 0.35 * ((35 + 2.5) * Math.log((35 + 2.5) / 2.5) - 35);
  assert.ok(Math.abs(auc - exact) < 1e-9 * Math.abs(exact), `auc ${auc} vs ${exact}`);
});
// Checked against the closed form (Emax) and a fine integral (Hill); see hard-checks round four, 1 Jan 2027.
