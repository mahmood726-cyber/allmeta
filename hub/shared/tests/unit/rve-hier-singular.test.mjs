import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const RVE = require('../../../../shared/rve.js');
// Adversarial regression input, not research data.
const csv = '1,.8,.02,.1\n2,.9,.09,.4\n3,.1,.03,.7\n4,-.8,.1,1';
const rows = csv.split('\n').map(line => {
  const [cluster, yi, vi, x] = line.split(',').map(Number);
  return { cluster, yi, vi, X: [1, x] };
});
const notEstimable = /HIER variance components are not estimable/;

for (const method of ['CR1', 'CR2']) {
  test(`HIER refuses singleton moment equations before ${method} inference`, () => {
    assert.throws(() => RVE.fitHIER(rows, { method }), notEstimable);
  });
}

for (const epsilon of [0, 1e-13]) {
  test(`HIER checks residual moment identifiability with repeated effects (epsilon=${epsilon})`, () => {
    // The predictor absorbs one member of the only repeated cluster (exactly
    // or to numerical precision), leaving effectively singleton residuals.
    const repeated = [
      { cluster: 1, yi: .3, vi: .05, X: [1, 1] },
      ...rows.map((r, i) => ({ ...r, X: [1, i === 0 ? epsilon : 0] }))
    ];
    assert.throws(() => RVE.fitHIER(repeated, { method: 'CR1' }), notEstimable);
  });
}

test('HIER page clears earlier inference and exports when moment equations are unidentifiable', async () => {
  const p = loadPage('rve-meta/index.html', {
    shared: ['shared/stats-qt.js', 'shared/rve-eigen.js', 'shared/rve.js', 'shared/rve-extras.js'],
    globals: { WebAssembly, atob }
  });
  p.el('src').value = csv;
  p.el('f-names').value = 'x';
  p.el('f-rho').value = '0.8';
  p.el('f-model').value = 'CORR';
  await p.ctx.AlmRVEEigen.ready;
  p.fire('fit-form', 'submit');
  assert.ok(p.ctx.__almLastRVE());
  assert.notEqual(p.el('coef-body').innerHTML, '');
  p.el('f-model').value = 'HIER';
  p.fire('f-model', 'change');
  p.fire('fit-form', 'submit');
  assert.match(text(p.el('meta-row').innerHTML), notEstimable);
  assert.equal(p.el('coef-body').innerHTML, '');
  assert.equal(p.ctx.__almLastRVE, null);
  assert.equal(p.el('btn-rho-sens').disabled, true);
});
