import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
require('../../../../shared/stats-qt.js');
const RVE = require('../../../../shared/rve.js');
// Adversarial review input, not research data.
const rows = [1, 2, 3, 4, 5, 6].map((y, i) => ({
  cluster: 'ABC'[Math.floor(i / 2)], yi: y / 1000, vi: 1e-6, X: [1]
}));
const adjustmentError = /HIER CR2 adjustment is not estimable/;

test('HIER refuses small variances that zero every CR2 adjustment direction', () => {
  assert.throws(() => RVE.fitHIER(rows), adjustmentError);
});

test('HIER also refuses a partially truncated CR2 adjustment', () => {
  // With E = 1.1e-5, the two eigenvalues are E^2 and (2/3)E^2:
  // only the latter falls below the absolute 1e-10 cutoff.
  assert.throws(() => RVE.fitHIER(rows.map(r => ({ ...r, vi: 1.1e-5 })), {
    tau2: 0, omega2: 0
  }), adjustmentError);
});

test('HIER does not substitute cluster-count df when Satterthwaite terms underflow', () => {
  // A change of predictor units leaves the adjustment intact, but the squared
  // Gram products underflow. No finite df can be justified by that calculation.
  assert.throws(() => RVE.fitHIER(rows.map(r => ({ ...r, vi: 1, X: [1e90] })), {
    tau2: 0, omega2: 0
  }), /HIER Satterthwaite degrees of freedom are not estimable/);
});

test('HIER page clears previous inference and exports after a small-variance failure', async () => {
  const p = loadPage('rve-meta/index.html', {
    shared: ['shared/stats-qt.js', 'shared/rve-eigen.js', 'shared/rve.js', 'shared/rve-extras.js'],
    globals: { WebAssembly, atob }
  });
  p.el('f-names').value = '';
  p.el('f-model').value = 'HIER';
  await p.ctx.AlmRVEEigen.ready;
  p.fire('f-model', 'change');
  const csv = scale => rows.map(r => [r.cluster, r.yi * scale, r.vi * scale * scale].join(',')).join('\n');
  p.el('src').value = csv(1000);
  p.fire('fit-form', 'submit');
  const previous = p.ctx.__almLastRVE().coefficients[0];
  // Balanced cluster means 1.5, 3.5, 5.5 give SE = sqrt(4/3), df = 2.
  assert.ok(Math.abs(previous.se - Math.sqrt(4 / 3)) < 1e-12);
  assert.ok(Math.abs(previous.df - 2) < 1e-12);
  assert.ok(previous.ci_lo < 0 && previous.ci_hi > 0);
  assert.ok(previous.p > 0.09 && previous.p < 0.10);

  p.el('src').value = csv(1);
  p.fire('fit-form', 'submit');
  assert.match(text(p.el('meta-row').innerHTML), adjustmentError);
  assert.equal(p.el('coef-body').innerHTML, '');
  assert.equal(p.ctx.__almLastRVE, null);
  assert.equal(p.el('btn-rho-sens').disabled, true);
});
