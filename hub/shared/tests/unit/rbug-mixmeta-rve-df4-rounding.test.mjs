// rve-meta low-df warning. With five balanced clusters and equal variances the Satterthwaite df of the
// intercept is exactly 4, but for some orders of the cluster labels it is computed as 3.9999999999999987,
// and the page printed "Warning: df < 4 for (intercept) (df 4.00)". Generated data, not research data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

async function fit(lines) {
  const p = loadPage('rve-meta/index.html', {
    shared: ['shared/stats-qt.js', 'shared/rve-eigen.js', 'shared/rve.js', 'shared/rve-extras.js'],
    globals: { WebAssembly, atob }
  });
  p.el('src').value = ['study,effectsize,var', ...lines].join('\n');
  p.el('f-names').value = '';
  p.el('f-rho').value = '0.8';
  p.el('f-model').value = 'CORR';
  await p.ctx.AlmRVEEigen.ready;
  p.fire('fit-form', 'submit');
  assert.ok(p.ctx.__almLastRVE(), text(p.el('meta-row').innerHTML));
  return text(p.el('meta-row').innerHTML);
}

test('no "df < 4" warning when the df is 4 up to rounding', async () => {
  const shown = await fit(['3,0.398,0.01', '2,0.263,0.01', '5,0.744,0.01', '1,0.090,0.01', '4,0.560,0.01']);
  assert.doesNotMatch(shown, /df (<|&lt;) 4/);
});

test('the warning stays for a df that is below 4', async () => {
  const shown = await fit(['1,0.398,0.01', '2,0.263,0.01', '3,0.744,0.01', '4,0.090,0.01']);
  assert.match(shown, /df (<|&lt;) 4 for \(intercept\) \(df 3\.00\)/);
});
