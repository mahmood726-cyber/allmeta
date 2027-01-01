'use strict';
// R check (validation/dose, 1 Jan 2027): with a dose range that starts at 0 the page's 400-panel Simpson AUC missed R's
// integrate() by up to 5e-5 for log-linear curves (shift = half the smallest dose) and up to 1.4e-5 for Hill curves.
// The log-linear integral has a closed form, so the page is checked against it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./limitations-helper.cjs');
test('AUC of a log-linear curve over [0, 80] equals the analytic integral to 1e-6', async () => {
  const p = await load();
  const api = p.ctx.__p61;
  api.state.freeBaseline = false;
  const pts = [[0, 0], [1, 0.25], [3, 0.5], [10, 0.8], [30, 1.1], [80, 1.3]].map(([dose, value]) => ({ dose, value, weight: 100 }));
  const fit = api.fitModel(pts, 'log_linear');
  assert.ok(fit, 'fit exists');
  api.state.treatments = ['A']; api.state.tau2ByTreatment = {}; api.state.data = pts.map(r => ({ treatment: 'A', ...r }));
  const st = api.computeStats({ A: fit }, { minDose: 0, maxDose: 80 }, 10, null).find(Boolean);
  const s = fit.shift; const F = d => (d + s) * Math.log((d + s) / s) - d;   // integral of log1p(d / s) from 0 to d
  const exact = fit.slope * (F(80) - F(0));
  assert.ok(Math.abs(st.auc - exact) < 1e-6, `auc ${st.auc} vs analytic ${exact} (shift ${s}, slope ${fit.slope})`);
});
