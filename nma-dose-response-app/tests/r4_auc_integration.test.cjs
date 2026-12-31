'use strict';
// AUC must match the integral of the fitted curve to 1e-6. The old 80-panel trapezoid was off by up to 4e-5
// against R's analytic log-linear integral (author R check on main 38c0eadf9, k2_fixed and k2_reml).
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./limitations-helper.cjs');
test('computeStats AUC equals a fine numerical integral of the fitted curve', async () => {
  const p = await load();
  const api = p.ctx.__p61;
  api.state.freeBaseline = false;
  const pts = [[1, 0.2], [5, 0.5], [10, 0.8], [20, 0.9]].map(([dose, value]) => ({ dose, value, weight: 100 }));
  const fit = api.fitModel(pts, 'log_linear');
  assert.ok(fit, 'fit exists');
  api.state.treatments = ['A']; api.state.tau2ByTreatment = {}; api.state.data = pts.map(r => ({ treatment: 'A', ...r }));
  const range = { minDose: 1, maxDose: 20 };
  const st = api.computeStats({ A: fit }, range, 10, null).find(Boolean);
  let ref = 0; const n = 200000, h = 19 / n;
  for (let i = 0; i <= n; i++) ref += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * api.predictModel(fit, 1 + i * h);
  ref *= h / 3;
  assert.ok(Math.abs(st.auc - ref) < 1e-6, `auc ${st.auc} vs ${ref}`);
});
