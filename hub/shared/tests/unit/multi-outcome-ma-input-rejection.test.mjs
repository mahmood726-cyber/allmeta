import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

// Synthetic numerical inputs, not clinical study results.
const src = 'A, 0.1, 0.1, 0.2, 0.1, 0.3, 0.1\nB, 0.2, 0.1, 0.3, 0.1, 0.4, 0.1\nC, 0.3, 0.1, 0.4, 0.1, 0.5, 0.1';
const page = () => loadPage('multi-outcome-ma/index.html', {
  shared: ['shared/ma-core.js', 'shared/multi-outcome-ma.js'],
});
function fittedPage() {
  const p = page();
  p.el('src').value = src;
  p.el('f-rho-within').value = '0.3';
  p.fire('btn-run');
  assert.equal(p.ctx.__almLastMultiOutcome().K, 3);
  assert.match(p.el('qs:#compare-table tbody').innerHTML, /Multivariate REML/);
  return p;
}
function rejected(p) {
  assert.equal(p.ctx.__almLastMultiOutcome, null);
  assert.match(text(p.el('bivariate-summary').innerHTML), /Not fitted/i);
  assert.equal(p.el('qs:#sigma-table tbody').innerHTML, '');
  assert.equal(p.el('qs:#compare-table tbody').innerHTML, '');
}

test('page rejects an indefinite equicorrelation covariance for K = 3', () => {
  const p = page();
  p.el('src').value = src;
  p.el('f-rho-within').value = '-0.8';
  p.fire('btn-run');
  rejected(p);
  assert.match(text(p.el('bivariate-summary').innerHTML), /correlation|covariance/i);
});

test('page clears every result after a row loses its final SE', () => {
  const p = fittedPage();
  p.el('src').value = src.slice(0, src.lastIndexOf(','));
  p.fire('btn-run');
  rejected(p);
});

test('page rejects an entirely missing outcome without throwing or retaining results', () => {
  const p = fittedPage();
  p.el('src').value = src.split('\n').map(row => row.split(',').slice(0, 5).concat(['NA', 'NA']).join(',')).join('\n');
  assert.doesNotThrow(() => p.fire('btn-run'));
  rejected(p);
  assert.match(text(p.el('bivariate-summary').innerHTML), /outcome 3.*(observ|stud)/i);
});
