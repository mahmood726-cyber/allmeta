// nma-global-inconsistency: a design model with as many parameters as contrasts (df = 0) has no residual to split, so
// I² does not exist (netmeta gives NA). Rounding noise in Q (about 1e-31) made the page print I² = 100.0%.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const run = (src) => {
  const p = loadPage('nma-global-inconsistency/index.html', { pick: s => s.includes('function pchi(') });
  p.ctx.__almNgiLoad(src);
  return { body: text(p.el('cmp-body').innerHTML), last: p.ctx._almLastNgi() };
};
const NETS = {
  'triangle plus a spur': 'A, B, -0.37, 0.12\nA, C, 0.61, 0.13\nB, C, 0.13, 0.19\nC, D, 0.7, 0.21',
  'star': 'P, X, 0.31, 0.11\nP, Y, 0.57, 0.17\nP, Z, -0.23, 0.13',
  'chain': 'A, B, 0.1, 0.07\nB, C, 0.7, 0.3\nC, D, -1.3, 0.9',
};
for (const [name, src] of Object.entries(NETS)) test(`${name}: I² with df = 0 is not estimable, never 100%`, () => {
  const { body, last } = run(src);
  assert.equal(last.full.df, 0);
  // Unestimable is null in the export, never a numerical 0 (it was exported as I2 = 0 and tau2 = 0).
  assert.equal(last.full.I2, null);
  assert.equal(last.full.tau2, null);
  assert.match(body, /Design \(full\) 0\.00 0 not estimable not estimable$/);
});

test('I² with df above 0 is unchanged', () => {
  const { body, last } = run('A, B, -0.37, 0.12\nA, C, 0.61, 0.13\nB, C, 0.13, 0.19\nC, D, 0.7, 0.21');
  assert.equal(last.cons.df, 1);
  assert.ok(Math.abs(last.cons.I2 - 100 * (last.cons.Q - 1) / last.cons.Q) < 1e-12);
  assert.match(body, /Consistency [\d.]+ 1 [\d.]+ [\d.]+%/);
});
