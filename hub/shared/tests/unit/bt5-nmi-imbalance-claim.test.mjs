// nmi: any shift larger than one standard error was explained as "effect-modifier imbalance was materially biasing the
// indirect comparison", also in networks whose studies are perfectly balanced and for comparisons the studies make
// directly. The shift then only says that x* is a different population from the pooled one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const SHARED = ['shared/nma-multiarm-v1.js', 'shared/nmi.js'];
function interp(rows, xstar) {
  const p = loadPage('nmi/index.html', { shared: SHARED, pick: s => /AlmNMI/.test(s) });
  p.ctx.document.querySelectorAll = sel => sel === '#rows tr'
    ? rows.map(r => ({ querySelectorAll: () => r.map(v => ({ value: String(v) })) })) : [];
  Object.entries({ xstar, ref: 'A', model: 'fe', cov: 'independent', alpha: '0.05' }).forEach(([k, v]) => { p.el(k).value = String(v); });
  p.fire('run');
  assert.equal(p.el('err').textContent, '');
  return text(p.el('interp').innerHTML);
}
const CLAIM = /imbalance|biasing/;

test('balanced studies (same levels, same SEs): the shift is not put down to imbalance', () => {
  const t = interp([
    ['S1', 'A', 'B', 0, 0.2, 0.2, 1, 1.2, 0.2],
    ['S2', 'A', 'C', 0, 0.5, 0.2, 1, 1.5, 0.2],
  ], 1);
  assert.match(t, /shifts A→[BC] by \+0\.500 /);
  assert.match(t, /larger than the naive standard error/);
  assert.doesNotMatch(t, CLAIM);
});

test('a comparison that has a direct study is not called indirect, even when the studies differ', () => {
  const t = interp([
    ['S1', 'A', 'B', 0, 0.2, 0.1, 1, 2.2, 0.4],
    ['S2', 'A', 'C', 0, 0.5, 0.2, 1, 0.5, 0.2],
  ], 0.5);
  if (/shifts A→B/.test(t)) assert.doesNotMatch(t, CLAIM);
  assert.doesNotMatch(t, /indirect comparison was/);
});

test('the example (unbalanced studies, indirect B→C) still points to the imbalance, with the levels', () => {
  const t = interp([
    ['TRIAL-1', 'A', 'B', 0, 0.30, 0.44, 1, 1.30, 0.22], ['TRIAL-2', 'A', 'B', 0, 0.42, 0.46, 1, 1.24, 0.24],
    ['TRIAL-3', 'A', 'C', 0, 0.55, 0.22, 1, 2.05, 0.44], ['TRIAL-4', 'A', 'C', 0, 0.48, 0.24, 1, 2.12, 0.46],
  ], 0.5);
  // study levels by inverse-variance weight: 0.44^2/(0.44^2+0.22^2) = 0.8, 0.786, 0.2, 0.214
  assert.match(t, /shifts B→C by \+0\.\d+ .*larger than the naive standard error.*No study compares B and C directly.*average modifier levels, 0\.200 to 0\.800.*imbalance/);
});

test('a shift within one standard error carries no explanation', () => {
  assert.match(interp([['S1', 'A', 'B', 0, 0.2, 0.2, 1, 0.3, 0.2], ['S2', 'A', 'C', 0, 0.5, 0.2, 1, 0.6, 0.2]], 1), /naive network estimate\.$/);
});
