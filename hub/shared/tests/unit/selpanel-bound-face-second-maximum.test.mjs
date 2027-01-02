// pubbias-tests/selmodel-panel.js: where a step weight sits at its bound (an interval without observed p-values), the
// face delta = 100 can hold two maxima, at tau^2 = 0 and at tau^2 > 0. Every start of the first pass has delta near 1
// and slid to the same one. dat.chiarito2020 (metadat, k = 8; limit-ma/validate/corpus ids ::001 and ::002), steps
// 0.025: the panel stopped at tau^2 = 0, logLik -0.664956, mu -0.08526. metafor 4.8-0 selmodel(rma(yi, vi,
// method = "ML"), type = "stepfun", steps = 0.025), best of 36 starts (optim / nlminb / Nelder-Mead x delta.init x
// tau2.init): logLik -0.663710894465, mu 0.000480869, tau^2 0.0291619657, delta 99.99998.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../../../../', import.meta.url));
globalThis.window = globalThis;
globalThis.AlmMaCore = require(root + 'shared/ma-core.js');
const P = require(root + 'pubbias-tests/selmodel-panel.js');

const te = [-0.23640406385946866, -0.05739301931622265, 0.2917832401959961, 0.24001572146660477, -0.4414845861735093, -0.14145903624585232, -0.7054172731517601, 0.3283013223155642];
const se = [0.11236689356397682, 0.06831080901530515, 0.7655504247450002, 0.1534150496024423, 0.39222908652830374, 0.07202960121825634, 0.8730809816287276, 0.2903669911030913];
const vi = se.map(s => s * s);

test('the higher maximum on the delta = 100 face is found (metafor multi-start)', () => {
  const r = P.fit(te, vi, { type: 'stepfun', steps: [0.025] });
  assert.ok(Math.abs(r.ll - (-0.663710894465)) < 1e-7, 'logLik ' + r.ll);
  assert.ok(Math.abs(r.mu - 0.000480869) < 2e-6, 'mu ' + r.mu);
  assert.ok(Math.abs(r.tau2 - 0.0291619657) < 2e-6, 'tau2 ' + r.tau2);
  assert.ok(r.delta[1].estimate > 99.99);
  assert.ok(r.notes.some(n => /more than one local maximum/.test(n)), 'the lower maximum (-0.6650) is reported in a note');
  assert.ok(r.warnings.some(w => /equal to their lower or upper bound/.test(w)));
});
test('the same maximum after a change of units', () => {
  const c = 37, r = P.fit(te.map(y => y / c), vi.map(v => v / c / c), { type: 'stepfun', steps: [0.025] });
  assert.ok(Math.abs(r.mu * c - 0.000480869) < 2e-6, 'mu ' + r.mu * c);
  assert.ok(Math.abs(r.tau2 * c * c - 0.0291619657) < 2e-6);
});
test('fits whose first pass already holds the maximum are unchanged', () => {
  const r = P.fit(te, vi, { type: 'stepfun', steps: [0.05] });
  assert.ok(Math.abs(r.ll - (-0.28104440164115)) < 1e-9 && Math.abs(r.tau2 - 0.0498172174) < 1e-7, r.ll + ' ' + r.tau2);
});
