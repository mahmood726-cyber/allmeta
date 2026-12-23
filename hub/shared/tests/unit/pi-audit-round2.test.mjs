// Round 2 review of #852 (Codex second opinion on 9ffe2247): the new prediction intervals inherited two input/estimator
// defects. (1) quantile-ma pooled a missing effect (null from "NA" or blank) as 0, because the global isFinite(null) is
// true, so one real study gave k = 2 and a PI. (2) cross-design and cross-network set the DL tau2 to 0 whenever
// sum(w) - sum(w^2)/sum(w) <= 1e-12 in absolute terms, i.e. for any large variances: effects [0, 1e8] with variances
// 1e14 gave tau2 0. Expected (independent DL): Q = 50, tau2 = 4.9e15, SE 5e7, PI 5e7 +/- t_1 * sqrt(tau2 + SE^2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const CD = require('../../../../shared/cross-design.js');
const CN = require('../../../../shared/cross-network-synthesis.js');
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.abs(b);
const T975_1 = 12.706204736174698;

test('R2: DL tau2 and the PI are scale invariant (variances 1e14), cross-design and cross-network', () => {
  const tau2 = 4.9e15, se = 5e7, half = T975_1 * Math.sqrt(tau2 + se * se);
  const d = CD.fit_naive([{ yi: 0, vi: 1e14, design: 'rct' }, { yi: 1e8, vi: 1e14, design: 'rct' }]);
  assert.ok(near(d.tau2, tau2), 'cross-design tau2 ' + d.tau2);
  assert.ok(near(d.sePost, se), 'cross-design se ' + d.sePost);
  assert.ok(near(d.pi_lo, 5e7 - half, 1e-8) && near(d.pi_hi, 5e7 + half, 1e-8), `cross-design PI ${d.pi_lo}, ${d.pi_hi}`);
  const c = CN.fit([{ contrast: 'T', yi: 0, vi: 1e14, design: 'rct' }, { contrast: 'T', yi: 1e8, vi: 1e14, design: 'rct' }]).contrasts.T;
  assert.ok(near(c.tau2_rct, tau2), 'cross-network tau2 ' + c.tau2_rct);
  assert.ok(near(c.pi_lo, 5e7 - half, 1e-8) && near(c.pi_hi, 5e7 + half, 1e-8), `cross-network PI ${c.pi_lo}, ${c.pi_hi}`);
  // control: the same data in units of 1e7 give tau2 / 1e14
  assert.ok(near(CD.fit_naive([{ yi: 0, vi: 1, design: 'rct' }, { yi: 10, vi: 1, design: 'rct' }]).tau2, 49));
});

test('R2: quantile-ma does not pool a missing effect as 0 (no PI from one real study)', () => {
  global.window = global; require('../../../../shared/ma-core.js'); require('../../../../shared/quantile-ma-v1.js');
  for (const miss of [null, '', 'NA', undefined]) {
    const r = global.AlmQuantileMA.analyze({ quantiles: [0.25, 0.75], studies: [{ label: 'A', est: [miss, 0], se: [1, 1] }, { label: 'B', est: [0, 0], se: [1, 1] }] });
    const q1 = r.profile[0];
    assert.equal(q1.k, 1, 'first quantile has one usable effect: ' + JSON.stringify(miss));
    assert.equal(q1.piLo, null);
  }
});
