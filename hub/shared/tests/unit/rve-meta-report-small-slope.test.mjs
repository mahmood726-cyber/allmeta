// rve-meta: the Markdown report printed a slope with SE below 0.001 as 0.0000 [0.0000 to 0.0000]
// while the page table shows its digits. Predictor in units 1e6 times larger.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../../../../shared/rve-extras.js');
const res = se => ({
  model: { working_model: 'CORR', p_coefficients: 2, rho: 0.8, tau2: 0.05, k_effects: 9, m_clusters: 5 },
  software: { version: '', url: 'u' }, conditioning: { kappa_XtWX: 10 }, warnings: [],
  inputs: { predictor_names: ['dose'], rows: [], centred: false },
  coefficients: [{ term: 'dose', estimate: 1.23456 * se, se, t: 1.23456, df: 5, ci_lo: -1.336 * se, ci_hi: 3.805 * se, p: 0.27 }]
});
const row = se => E.toReportMarkdown(res(se), '2026-01-01').split('\n').find(l => l.startsWith('| dose'));
test('small standard error: digits are shown', () => {
  assert.match(row(8e-8), /\| 9\.876e-8 \| 8\.000e-8 \| 1\.23 \| 5\.00 \| -1\.069e-7 to 3\.044e-7 \|/);
});
test('ordinary standard error: unchanged', () => {
  assert.match(row(0.1), /\| 0\.1235 \| 0\.1000 \| 1\.23 \| 5\.00 \| -0\.1336 to 0\.3805 \|/);
});
