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

// robumeta 2.1 (register row 1) and this engine up to December 2026 used an absolute eigenvalue cut-off of
// 1e-10 in the HIER adjustment matrices, whose entries carry effect-size units to the fourth power. The engine
// refused these inputs; robumeta returns a wrong standard error. The cut-off is now relative, so the fit is the
// rescaled fit of the same data in thousandfold units (cluster means 1.5, 3.5, 5.5: SE sqrt(4/3), df 2).
test('HIER fits small variances and agrees with the rescaled fit', () => {
  const f = RVE.fitHIER(rows);
  assert.ok(Math.abs(f.se_robust[0] * 1000 - Math.sqrt(4 / 3)) < 1e-9, `SE ${f.se_robust[0]}`);
  assert.ok(Math.abs(f.df[0] - 2) < 1e-9, `df ${f.df[0]}`);
});

test('HIER does not truncate part of the CR2 adjustment at small units', () => {
  // With E = 1.1e-5, the two eigenvalues are E^2 and (2/3)E^2: only the latter fell below the absolute
  // 1e-10 cut-off. The fit must equal the same data with effects x1000 and variances x1e6.
  const small = RVE.fitHIER(rows.map(r => ({ ...r, vi: 1.1e-5 })), { tau2: 0, omega2: 0 });
  const big = RVE.fitHIER(rows.map(r => ({ ...r, yi: r.yi * 1000, vi: 11 })), { tau2: 0, omega2: 0 });
  assert.ok(Math.abs(small.se_robust[0] * 1000 / big.se_robust[0] - 1) < 1e-9, `SE ${small.se_robust[0]} vs ${big.se_robust[0]}`);
  assert.ok(Math.abs(small.df[0] / big.df[0] - 1) < 1e-9, `df ${small.df[0]} vs ${big.df[0]}`);
  assert.ok(Number.isFinite(small.df[0]) && small.df[0] > 1);
});

test('HIER does not substitute cluster-count df when Satterthwaite terms underflow', () => {
  // A change of predictor units leaves the adjustment intact, but the squared
  // Gram products underflow. No finite df can be justified by that calculation.
  assert.throws(() => RVE.fitHIER(rows.map(r => ({ ...r, vi: 1, X: [1e90] })), {
    tau2: 0, omega2: 0
  }), /HIER Satterthwaite degrees of freedom are not estimable/);
});

test('HIER page fits small variances, and clears previous inference and exports after a failure', async () => {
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
  const small = p.ctx.__almLastRVE().coefficients[0];
  assert.ok(Math.abs(small.se * 1000 - Math.sqrt(4 / 3)) < 1e-9);
  assert.ok(Math.abs(small.df - 2) < 1e-9);
  assert.ok(Math.abs(small.p - previous.p) < 1e-9);

  // A fit that cannot be made (every effect in one study) must not leave the last result on screen.
  p.el('src').value = rows.map(r => ['A', r.yi, r.vi].join(',')).join('\n');
  p.fire('fit-form', 'submit');
  assert.equal(p.el('coef-body').innerHTML, '');
  assert.equal(p.ctx.__almLastRVE, null);
  assert.equal(p.el('btn-rho-sens').disabled, true);
});
