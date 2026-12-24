// Trial-design package register (rpact, gsDesign, RTSA; /r-package-bug-registers/ALLMETA_VS_TRIAL_DESIGN_PACKAGES.md).
// Class: two looks close in information. Re-run on pc2, R 4.6.0, 24 Dec 2026:
//   rpact 5.0.0   getDesignGroupSequential, one-sided alpha 0.025: true alpha 0.025398 (asOF 0.5, 0.51, 1),
//                 0.030674 (asOF 0.5, 0.505, 1), 0.032016 (asOF 0.5, 0.75, 0.755, 1), 0.044994 (OF 0.5, 0.75, 0.755, 1),
//                 0.166870 (asOF 0.5, 0.501, 1); a warning "outside validated range" is given and the design returned.
//   gsDesign 4.0.0 correct for those five; alpha not spent as stated, with no warning, from a gap of 0.001 down.
//   RTSA 0.2.2    boundaries(): 0.049402 for 0.05 at 0.5, 0.5005, 1; 0.038316 at 0.5, 0.5001, 1 (no warning).
// These tests pin that the sequential-ma engine (tsa, sequential-ma and living-rob-pool pages) spends the stated alpha
// on those inputs, and that the gsdesign engine does on the rpact cases. "True alpha" is from _gs-exact-oracle.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { exactGs, sum } from './_gs-exact-oracle.mjs';

const require = createRequire(import.meta.url);
const S = require('../../../../shared/sequential-ma.js');
const G = require('../../../../shared/gsdesign.js');

function seq(family, t, sided, alpha, convention) {
  const r = S.computeBoundary(t.map(x => ({ t: x, z: 0 })), { alpha, family, sided, spendingConvention: convention });
  const b = r.looks.map(l => (Number.isFinite(l.alpha_boundary) ? l.alpha_boundary : 40));
  const e = exactGs(t, b, sided === 2 ? b.map(x => -x) : null);
  return { b, total: sum(e.up) + (sided === 2 ? sum(e.lo) : 0), up: e.up,
    target: t.map(x => S._spendPerSide(family, alpha, Math.min(x, 1), sided, convention)) };
}

test('oracle self-check: Pocock 2.41318, five equal looks, two-sided 0.05', () => {
  const t = [0.2, 0.4, 0.6, 0.8, 1], e = exactGs(t, t.map(() => 2.41318), t.map(() => -2.41318));
  assert.ok(Math.abs(sum(e.up) + sum(e.lo) - 0.05) < 2e-6);
});

const RPACT_CASES = [[0.5, 0.51, 1], [0.5, 0.505, 1], [0.5, 0.75, 0.755, 1], [0.5, 0.501, 1], [0.5, 0.5001, 1], [0.7, 0.71, 0.72, 1]];
test('sequential-ma engine, one-sided 0.025: the rpact register timings spend 0.025 (rpact 5.0.0: 0.0254 to 0.398)', () => {
  for (const t of RPACT_CASES) for (const family of ['OBF', 'Pocock']) {
    const r = seq(family, t, 1, 0.025, 'total');
    assert.ok(Math.abs(r.total - 0.025) < 5e-7, `${family} ${t}: ${r.total}`);
    let cum = 0; r.up.forEach((p, k) => { cum += p; assert.ok(Math.abs(cum - r.target[k]) < 5e-7, `${family} ${t} look ${k + 1}`); });
  }
});

test('sequential-ma engine, two-sided 0.05, both spending conventions: gaps 0.01 down to 0.00001 spend 0.05', () => {
  for (const gap of [0.01, 0.005, 0.001, 0.0005, 0.0001, 0.00001]) for (const family of ['OBF', 'Pocock']) for (const conv of ['total', 'per-side']) {
    if (gap === 0.00001 && conv === 'per-side') continue;   // one slow case per family is enough
    const r = seq(family, [0.5, 0.5 + gap, 1], 2, 0.05, conv);
    assert.ok(Math.abs(r.total - 0.05) < 1e-6, `${family} ${conv} gap ${gap}: ${r.total}`);
  }
});

test('sequential-ma engine: a cumulative meta-analysis with small studies between large ones (40 looks) spends 0.05', () => {
  let c = 0; const raw = []; for (let i = 1; i <= 40; i++) { c += i % 5 === 0 ? 0.0005 : 0.03; raw.push(c); }
  const t = raw.map(x => x / c);
  for (const family of ['OBF', 'Pocock']) assert.ok(Math.abs(seq(family, t, 2, 0.05, 'total').total - 0.05) < 1e-6, family);
});

test('sequential-ma engine: looks closer than it can resolve are refused by name', () => {
  assert.throws(() => S.computeBoundary([0.5, 0.500001, 1].map(t => ({ t, z: 0 })), { family: 'OBF' }), /too close in information/);
  assert.throws(() => S.computeBoundary([0.5, 0.5, 1].map(t => ({ t, z: 0 })), { family: 'OBF' }), /strictly increasing/);
});

test('gsdesign engine: rpact register timings (gaps 0.005 and 0.01) spend 0.025 and equal gsDesign 4.0.0 bounds', () => {
  // gsDesign 4.0.0, gsDesign(k, test.type = 1, alpha = 0.025, timing, sfu = sfLDOF | sfLDPocock)$upper$bound
  const ref = [
    ['LDOF', [0.5, 0.51, 1], [2.9626, 3.0049, 1.9697]], ['LDOF', [0.5, 0.505, 1], [2.9626, 3.0161, 1.9692]],
    ['LDOF', [0.5, 0.75, 0.755, 1], [2.9626, 2.3590, 2.4189, 2.0162]], ['LDPocock', [0.7, 0.71, 0.72, 1], [2.0591, 2.2200, 2.2808, 2.2664]]];
  for (const [family, timing, bound] of ref) {
    const d = G.design({ testType: 1, alpha: 0.025, beta: 0.1, timing, sfu: { family, param: 1 } });
    bound.forEach((v, i) => assert.ok(Math.abs(d.upper.bound[i] - v) < 6e-5, `${family} ${timing}: ${d.upper.bound[i]} vs ${v}`));
    assert.ok(Math.abs(sum(exactGs(d.nI, d.upper.bound).up) - 0.025) < 2e-6, `${family} ${timing}`);
  }
});
