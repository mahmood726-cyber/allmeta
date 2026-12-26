// nma page, displays panel (nma/displays-panel.js) and net heat plot (nma/netheat-panel.js): the hat matrix,
// the contributions of direct comparisons, the rank probabilities and the small-study tests do not depend on
// the unit of the outcome. Multiplying every estimate and SE by s must leave all of them unchanged.
//
// Bug class: a matrix (pseudo-)inverse with a cutoff or an added constant that is absolute, not relative to
// the data (seen in netmeta 3.9-0: very precise studies, SE below about 0.0005, and outcomes in large units,
// "Senn2013 multiplied by 1e5"). The network fit of this page (shared/nma-multiarm-v1.js) is already pinned
// unit-free in b4-nma-unit-free.test.mjs. This file covers the displays built on top of it, whose Laplacian
// pseudo-inverse was solve(L - J/n) + J/n on the raw weights:
//   - Senn2013 x 1e5: hat-matrix entries wrong by up to 0.46 and random-walk contributions by 0.44, silently;
//   - SEs of about 1e-7 or 1e7 and beyond: "The network is disconnected or its weights are degenerate";
//   - net heat plot: refused at the same scales (it uses the same multi-arm reduction);
//   - rank probabilities: in units of 1e-10 to 1e-12 the integration steps were all skipped (mean rank off by 1.3).
// Reference: the page's own result at s = 1, which b4-nma-displays-r.test.mjs holds against netmeta 3.4-0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
globalThis.AlmNmaMultiarm = require('../../../../shared/nma-multiarm-v1.js');
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
const D = require('../../../../nma/displays-panel.js');
globalThis.AlmNmaDisplays = D;
const H = require('../../../../nma/netheat-panel.js');
const FX = JSON.parse(readFileSync(new URL('./rbug-nm-core-nma-displays-unit.json', import.meta.url), 'utf8'));
const IDS = ['senn', 'smoking', 'rd100k', 'star', 'k1tri'];
const rowsOf = (id, s) => FX[id].studlab.map((st, i) => ({ study: st, t1: FX[id].treat1[i], t2: FX[id].treat2[i], est: FX[id].TE[i] * s, se: FX[id].seTE[i] * s }));
const SCALES = [1e-12, 1e-10, 1e-9, 1e-8, 1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 1e2, 1e3, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e12];
const TOL = 1e-8;
const worst = { hat: 0, contribution: 0, rank: 0, pscore: 0, heat: 0 };

// largest absolute difference between two nested arrays / objects of numbers (same shape required)
function gap(a, b, path = '') {
  if (typeof a === 'number' && typeof b === 'number') return Number.isNaN(a) && Number.isNaN(b) ? 0 : Math.abs(a - b);
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') { assert.equal(b, a, `shape differs at ${path}`); return 0; }
  assert.equal(Object.keys(b).length, Object.keys(a).length, `shape differs at ${path}`);
  let m = 0; for (const k of Object.keys(a)) m = Math.max(m, gap(a[k], b[k], `${path}.${k}`));
  return m;
}
const invariant = (o) => ({ hat: o.hat.H, contribution: o.contribution.w, rank: o.rank && o.rank.rows.map((r) => [r.prob, r.sucra, r.meanRank]), pscore: o.pscore });

for (const id of IDS) for (const model of ['common', 'random']) for (const method of ['shortestpath', 'randomwalk']) {
  test(`${id}, ${model}, ${method}: hat matrix, contributions and ranks are the same in every outcome unit`, () => {
    const base = invariant(D.analyse(rowsOf(id, 1), { model, contribution: method }));
    const bad = [];
    for (const s of SCALES) {
      let o;
      try { o = invariant(D.analyse(rowsOf(id, s), { model, contribution: method })); } catch (e) { bad.push(`x${s}: refused: ${e.message}`); continue; }
      for (const k of Object.keys(base)) {
        const d = gap(base[k], o[k], k); if (d > worst[k]) worst[k] = d;
        if (!(d <= TOL)) bad.push(`x${s}: ${k} differs by ${d.toPrecision(3)}`);
      }
    }
    assert.deepEqual(bad, []);
  });
}

test('Senn2013 in units 1e5 times larger (the netmeta 3.9 "large units" example): contributions unchanged', () => {
  for (const method of ['shortestpath', 'randomwalk']) for (const model of ['common', 'random']) {
    const a = D.analyse(rowsOf('senn', 1), { model, contribution: method }), b = D.analyse(rowsOf('senn', 1e5), { model, contribution: method });
    assert.ok(gap(a.hat.H, b.hat.H) < TOL, `${model} hat matrix differs by ${gap(a.hat.H, b.hat.H)}`);
    assert.ok(gap(a.contribution.w, b.contribution.w) < TOL, `${model} ${method} contributions differ by ${gap(a.contribution.w, b.contribution.w)}`);
    // each row of the contribution matrix still sums to 1
    b.contribution.w.forEach((row, i) => assert.ok(Math.abs(row.reduce((x, y) => x + y, 0) - 1) < 1e-9, `row ${i} sums to ${row.reduce((x, y) => x + y, 0)}`));
  }
});

for (const id of ['senn', 'smoking', 'rd100k', 'k1tri']) for (const random of [false, true]) {
  test(`${id}, net heat plot (${random ? 'random' : 'common'}): Q decomposition, hat matrix and cells are the same in every outcome unit`, () => {
    const trts = [...new Set(rowsOf(id, 1).flatMap((r) => [r.t1, r.t2]))].sort();
    const pick = (h) => ({ H: h.H, Qinc: h.Qinc, diff: h.diff, decomp: [h.decomp.total.Q, h.decomp.within.Q, h.decomp.between.Q], order: h.order });
    const base = pick(H.heat(rowsOf(id, 1), trts, { random })), bad = [];
    for (const s of SCALES) {
      let h;
      try { h = pick(H.heat(rowsOf(id, s), trts, { random })); } catch (e) { bad.push(`x${s}: refused: ${e.message}`); continue; }
      const d = gap(base, h); if (d > worst.heat) worst.heat = d;
      if (!(d <= 1e-6)) bad.push(`x${s}: differs by ${d.toPrecision(3)}`);
    }
    assert.deepEqual(bad, []);
  });
}

test('control: a disconnected network is still refused in every unit', () => {
  for (const s of [1e-9, 1, 1e9]) {
    const rows = [{ study: '1', t1: 'A', t2: 'B', est: 0.1 * s, se: 0.2 * s }, { study: '2', t1: 'C', t2: 'D', est: 0.3 * s, se: 0.2 * s }, { study: '3', t1: 'A', t2: 'B', est: 0.2 * s, se: 0.3 * s }];
    assert.throws(() => D.analyse(rows, {}), /disconnected|singular|degenerate/i, `unit x${s}`);
  }
});

test('largest differences from the result at unit 1 (printed for the record)', () => {
  console.log('nma displays, outcome units 1e-12 to 1e12, max absolute differences:', JSON.stringify(worst));
});
