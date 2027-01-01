'use strict';
// Two points define the Emax curve exactly (zero baseline). The old bounds capped emax at 3 x the effect range, which
// excluded the exact solution (emax 1.2131, ED50 4.6372); R's weighted nonlinear least squares reaches it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./limitations-helper.cjs');
test('Emax fit on two points reaches the exact solution', async () => {
  const p = await load();
  const api = p.ctx.__p61;
  api.state.freeBaseline = false;
  const f = api.fitModel([{ dose: 2, value: 0.3655555555555556, weight: 100 }, { dose: 4, value: 0.5618181818181819, weight: 82.64462809917356 }], 'emax');
  assert.ok(f, 'fit exists');
  assert.ok(Math.abs(f.emax - 1.213138424680414) < 1e-3, 'emax ' + f.emax);
  assert.ok(Math.abs(f.ed50 - 4.637231502671709) < 1e-2, 'ed50 ' + f.ed50);
});
