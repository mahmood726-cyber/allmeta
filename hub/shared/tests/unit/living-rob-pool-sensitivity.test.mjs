// living-rob-pool: sensitivity to the assumed bias size (biasSensitivity) and the group-sequential overlay (sequentialOverlay).
//   sensitivity  against living-rob-pool-sensitivity-r-validation.json (metafor 4.8-0, R 4.5.1): at the last snapshot of each of
//                the 13 cases of living-rob-pool-r-validation.json, the pool for 7 multipliers of the RoB map and the
//                multiplier at which the 95% CI first changes between including and excluding 0.
//   overlay      boundaries are the engine of shared/sequential-ma.js (itself checked against exact mvtnorm recursion
//                and RTSA 0.2.2 in sequential-ma-r-validation.*); here the overlay is checked to feed it
//                z = mu / se, t = information / required information, to skip snapshots that add no information,
//                and to reproduce the exact boundaries of that archived reference for the same information fractions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/living-rob-pool.js');
const S = require('../../../../shared/sequential-ma.js');
const SENS = JSON.parse(readFileSync(new URL('./living-rob-pool-sensitivity-r-validation.json', import.meta.url), 'utf8'));
const BASE = JSON.parse(readFileSync(new URL('./living-rob-pool-r-validation.json', import.meta.url), 'utf8'));
const SEQ = JSON.parse(readFileSync(new URL('./sequential-ma-r-validation.json', import.meta.url), 'utf8'));
const toRows = rows => rows.map(([yi, vi, pub, hist]) => ({
  yi, vi, published_date: pub, rob_history: hist.split(';').map(h => { const [date, rob] = h.split('|'); return { date, rob }; }),
}));
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));

test('bias-size sensitivity equals metafor for 13 cases x 7 multipliers (1e-9)', () => {
  let n = 0, max = 0;
  for (const c of SENS.cases) {
    const rows = toRows(BASE.cases.find(b => b.name === c.name).rows);
    const got = M.biasSensitivity(rows, c.date, { scales: c.table.map(t => t.scale) });
    c.table.forEach((r, i) => {
      const g = got.table[i];
      if (r.k === null) { assert.ok(!Number.isFinite(g.mu), `${c.name} x${r.scale}: R has fewer than 2 studies`); return; }
      assert.equal(g.k, r.k, `${c.name} x${r.scale} k`);
      for (const [a, b, lab] of [[g.mu, r.mu, 'mu'], [g.se, r.se, 'se'], [g.ci_lo, r.lo, 'lo'], [g.ci_hi, r.hi, 'hi'], [g.tau2, r.tau2, 'tau2']]) {
        const e = rel(a, b); max = Math.max(max, e); n++;
        assert.ok(e <= 1e-9, `${c.name} x${r.scale} ${lab}: ${a} vs R ${b}`);
      }
    });
  }
  console.log(`# sensitivity: ${n} values, max relative difference ${max.toExponential(2)}`);
  assert.ok(n > 300);
});

test('the tipping multiplier equals the one found with rma() (1e-6), including whether a study is dropped there', () => {
  let found = 0, none = 0;
  for (const c of SENS.cases) {
    const rows = toRows(BASE.cases.find(b => b.name === c.name).rows);
    const t = M.biasSensitivity(rows, c.date, { scales: [1] }).tipping;
    assert.equal(t.from, c.tipping_from, `${c.name} state at 1`);
    if (c.tipping === null) { assert.equal(t.scale, null, `${c.name}: R finds no change up to 4`); none++; }
    else { assert.ok(Math.abs(t.scale - c.tipping) <= 1e-6, `${c.name}: ${t.scale} vs R ${c.tipping}`); assert.equal(t.jump, c.jump, `${c.name} jump`); found++; }
  }
  console.log(`# tipping: ${found} cases with a tipping multiplier, ${none} without`);
  assert.ok(found >= 1 && none >= 1, 'both kinds of case are present');
});

test('multiplier 1 is the page pool, multiplier 0 is the plain random-effects pool, a negative multiplier is refused', () => {
  const c = BASE.cases[0], rows = toRows(c.rows), d = c.snapshots[c.snapshots.length - 1].date;
  const s = M.biasSensitivity(rows, d, { scales: [0, 1] });
  const main = M.poolOverTime(rows, [d])[0];
  assert.equal(s.table[1].mu, main.mu); assert.equal(s.table[1].se, main.se);
  const plain = rows.map(r => ({ ...r, rob_history: [] }));
  assert.ok(rel(M.poolOverTime(plain, [d])[0].mu, s.table[0].mu) < 1e-12);
  assert.throws(() => M.biasSensitivity(rows, d, { scales: [-1] }), /biasScale/);
});

test('overlay feeds the sequential engine: z = mu/se, t = (1/se^2)/required information', () => {
  const c = BASE.cases[0], rows = toRows(c.rows);
  const series = M.poolOverTime(rows, c.snapshots.map(s => s.date));
  const ov = M.sequentialOverlay(series, { requiredInfo: 1000 });
  assert.ok(ov.looks.length >= 3);
  const ref = S.computeBoundary(ov.looks.map(l => ({ t: l.I / 1000, z: l.z })), { alpha: 0.05, family: 'OBF', sided: 2, spendingConvention: 'per-side' });
  ov.looks.forEach((l, i) => {
    assert.equal(l.boundary, ref.looks[i].alpha_boundary);
    assert.ok(rel(l.z, series.find(s => s.date === l.date).mu / series.find(s => s.date === l.date).se) < 1e-15);
    assert.ok(rel(l.I, 1 / Math.pow(series.find(s => s.date === l.date).se, 2)) < 1e-12);
  });
  assert.equal(ov.source, 'given');
});

test('overlay boundaries equal the archived exact R solution at the same information fractions (1e-6 in z)', () => {
  let n = 0;
  for (const e of SEQ.exact.filter(x => x.sided === 2 && x.family === 'OBF' && x.convention === 'per-side' && x.t.length >= 2 && x.t.every(t => t <= 1))) {
    // series whose snapshots have information t * 500 and z = 3
    const series = e.t.map((t, i) => ({ date: `2024-01-${String(i + 1).padStart(2, '0')}`, mu: 3 / Math.sqrt(500 * t), se: 1 / Math.sqrt(500 * t) }));
    const ov = M.sequentialOverlay(series, { requiredInfo: 500, alpha: e.alpha });
    ov.looks.forEach((l, k) => { assert.ok(Math.abs(l.boundary - e.b[k]) <= 1e-6, `alpha ${e.alpha} look ${k}: ${l.boundary} vs R ${e.b[k]}`); n++; });
  }
  console.log(`# overlay vs exact R: ${n} boundaries`);
  assert.ok(n >= 8, `${n} boundaries compared`);
});

test('required information from a target effect: (z_{1-a/2}+z_{1-b})^2 / delta^2; none given: the last snapshot is the full information, said', () => {
  const series = [0.1, 0.07, 0.05].map((se, i) => ({ date: `2024-0${i + 1}-01`, mu: 0.3, se }));
  const a = M.sequentialOverlay(series, { delta: 0.2 });
  const need = Math.pow(1.959963984540054 + 0.8416212335729143, 2) / 0.04;
  assert.ok(Math.abs(a.required_info - need) < 1e-9 && a.source === 'delta');
  const b = M.sequentialOverlay(series, {});
  assert.equal(b.source, 'last-snapshot'); assert.ok(Math.abs(b.looks[2].t - 1) < 1e-12);
  assert.match(b.warning, /last snapshot/);
});

test('a snapshot that adds no information is left out and listed; information beyond the requirement has no alpha left', () => {
  const series = [
    { date: '2024-01-01', mu: 0.3, se: 0.1 }, { date: '2024-02-01', mu: 0.31, se: 0.1 },       // no added information
    { date: '2024-03-01', mu: 0.3, se: 0.05 }, { date: '2024-04-01', mu: NaN, se: NaN },
    { date: '2024-05-01', mu: 0.3, se: 0.02 }, { date: '2024-06-01', mu: 0.3, se: 0.01 }];
  const ov = M.sequentialOverlay(series, { requiredInfo: 1000 });
  assert.deepEqual(ov.skipped.map(s => s.date), ['2024-02-01', '2024-04-01']);
  assert.equal(ov.looks.length, 4);
  // the first look past the required information takes the alpha that is left (a finite boundary); later ones have none
  assert.equal(ov.looks[2].t, 2.5); assert.equal(ov.looks[2].alpha_exhausted, false); assert.ok(Number.isFinite(ov.looks[2].boundary));
  assert.equal(ov.looks[3].alpha_exhausted, true); assert.equal(ov.looks[3].crossed, null);
});

test('the same z is inside the boundary early and beyond it late: significance at 1.96 alone is flagged provisional', () => {
  const series = [{ date: '2024-01-01', mu: 0.25, se: 0.1 }, { date: '2024-02-01', mu: 0.25, se: 0.05 }, { date: '2024-03-01', mu: 0.25, se: 0.03 }];
  const ov = M.sequentialOverlay(series, { requiredInfo: 1111 });
  assert.equal(ov.looks[0].fixed_sample_significant, true); assert.equal(ov.looks[0].crossed, false);
  assert.equal(ov.looks[2].crossed, true);
});

import { loadPage, text } from './helpers/page-vm.mjs';
test('the page shows the sensitivity table, the tipping sentence and the boundary table for its default data', () => {
  const p = loadPage('living-rob-pool/index.html', { shared: ['shared/ma-core.js', 'shared/sequential-ma.js', 'shared/living-rob-pool.js'] });
  p.el('src').value = readFileSync(new URL('../../../../living-rob-pool/index.html', import.meta.url), 'utf8').match(/<textarea[^>]*id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  p.el('f-delta').value = '0.2';
  p.fire('btn-run');
  const sens = [...p.el('qs:#sens tbody').innerHTML.matchAll(/<tr>(.*?)<\/tr>/g)].map(r => [...r[1].matchAll(/<td>(.*?)<\/td>/g)].map(c => text(c[1])));
  assert.equal(sens.length, 5);
  const ref = SENS.cases.find(c => c.name === 'page-default');
  assert.equal(sens[0][2], ref.table.find(t => t.scale === 0).mu.toFixed(4));
  assert.equal(sens[2][2], ref.table.find(t => t.scale === 1).mu.toFixed(4));
  assert.match(text(p.el('sens-tip').textContent), /keeps excluding 0 for every factor from 1 up to 4/);
  const seq = [...p.el('qs:#seq tbody').innerHTML.matchAll(/<tr>(.*?)<\/tr>/g)];
  assert.ok(seq.length >= 3, 'boundary rows');
  assert.match(text(p.el('seq-note').textContent), /independent increments/);
});

test('overlay boundaries equal gsDesign 4.0.0 (sfLDOF, one-sided alpha 0.025, timing as below) to 5e-4 (the R output is printed to 3 dp)', () => {
  // gsDesign(k=6, test.type=1, alpha=0.025, sfu=sfLDOF, timing=fr)$upper$bound, R 4.5.1 on pc2 (validation/uc-b8-b12-f/b11_robpool.R).
  // Before: the overlay defaulted to the 'total' convention and gave 3.256 2.859 2.482 2.334 2.098 2.139.
  const fr = [0.362, 0.480, 0.647, 0.765, 0.963, 1], gs = [3.547, 3.048, 2.581, 2.378, 2.076, 2.100];
  const series = fr.map((t, i) => ({ date: `2024-01-${String(i + 1).padStart(2, '0')}`, mu: 3 / Math.sqrt(1000 * t), se: 1 / Math.sqrt(1000 * t) }));
  const ov = M.sequentialOverlay(series, { requiredInfo: 1000 });
  ov.looks.forEach((l, k) => assert.ok(Math.abs(l.boundary - gs[k]) <= 5e-4, `look ${k}: page ${l.boundary} vs gsDesign ${gs[k]}`));
  assert.equal(ov.looks.length, 6);
});

test('without a target effect the note states the last boundary that was calculated, not "the usual 1.96"', () => {
  const se = [0.05, 0.036, 0.03], series = se.map((s, i) => ({ date: `2024-0${i + 1}-01`, mu: 0.25, se: s }));
  const ov = M.sequentialOverlay(series, {}), last = ov.looks[2].boundary;
  assert.equal(ov.source, 'last-snapshot'); assert.equal(ov.looks[2].t, 1); assert.ok(last > 1.97, String(last));
  assert.ok(ov.warning.includes(`Its boundary is ${last.toFixed(3)}, above the 1.96 of a single analysis`), ov.warning);
  const one = M.sequentialOverlay(series.slice(0, 1), {});   // one look: nothing was spent before it
  assert.ok(one.warning.includes('Its boundary is 1.960, as in a single analysis'), one.warning);
  const p = loadPage('living-rob-pool/index.html', { shared: ['shared/ma-core.js', 'shared/sequential-ma.js', 'shared/living-rob-pool.js'] });
  p.el('src').value = readFileSync(new URL('../../../../living-rob-pool/index.html', import.meta.url), 'utf8').match(/<textarea[^>]*id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  p.fire('btn-run');
  assert.match(text(p.el('seq-note').textContent), /Its boundary is 2\.100, above the 1\.96 of a single analysis/);
});
