// Test bench: faults registered for R package meta 9.0-0 (register rows 16, 21, 22, 23, 25, 26, 118), run against the
// "Weights of your own choosing" panel of multiplicative-ma (user-weights.js). Pins that the panel does not show these
// faults on the tested inputs:
//   rows 21, 22  the weights stay with their studies when a study is left out or has a missing effect (meta returns
//                a weight vector one element short, which is then recycled against the study list);
//   row 23       a fixed tau^2 is the one used in the standard error (meta reports the preset and uses another);
//   rows 25, 26  the Knapp-Hartung and the sandwich (cluster-robust, one cluster per study) intervals with user
//                weights are computed, not the classic interval under another name;
//   row 118      every row of the result has a label (checked on the CSV export).
// Row 16 (null value subtracted twice) has no counterpart: the panel tests against 0 only; the statistic is pinned.
// Reference: fixtures/meta-bench-D-heterogeneity-user-weights.json, made by meta-bench-D-heterogeneity-user-weights.R:
// metafor 4.8-0 rma(yi, vi, weights = , method = , test = [, tau2 = ]) and robust(cluster = 1:k, adjust = TRUE) on the
// analysed studies, 126 fits (5 study sets x 4 weightings x DL / REML / PM x z / knha, and three fixed tau^2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const U = require('../../../../multiplicative-ma/user-weights.js');
const F = JSON.parse(readFileSync(new URL('../fixtures/meta-bench-D-heterogeneity-user-weights.json', import.meta.url), 'utf8'));
const D = F.data;
const near = (a, b, what, tol = 1e-9) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);

test('meta 8.3-0 shows rows 16, 21, 23 and 25 on the register data (for the record)', () => {
  const m = F.meta83;
  assert.equal(F.provenance.metafor, '4.8.0');
  assert.equal(m.row21_len_w_common, 8, 'nine studies, one excluded: meta keeps eight weights for a nine-row study list');
  assert.ok(Math.abs(m.row16_stat - m.row16_correct) > 2, 'null subtracted twice');
  assert.equal(m.row23_se_tau01, m.row23_se_tau2); assert.equal(m.row23_tau_reported, 2);
  assert.deepEqual(m.row25_kr, m.row25_classic);
});

test('rows 21-26: 126 fits against metafor rma(weights = ), with studies left out, fixed tau^2, Knapp-Hartung and sandwich', () => {
  assert.equal(F.cases.length, 126);
  for (const c of F.cases) {
    const keep = c.keep.map((i) => i - 1), tag = `${c.scheme} ${c.method} ${c.test} keep ${c.keep.join('')}${c.tau2fixed === null ? '' : ' tau2=' + c.tau2fixed}`;
    const o = { scheme: c.scheme, method: c.method, test: c.test, ni: keep.map((i) => D.n[i]), weights: keep.map((i) => D.w[i]) };
    if (c.tau2fixed !== null) o.tau2 = c.tau2fixed;
    const r = U.fit(keep.map((i) => D.y[i]), keep.map((i) => D.se[i] ** 2), o);
    assert.equal(r.k, c.k, tag);
    near(r.mu, c.b, tag + ' estimate'); near(r.se, c.se, tag + ' SE'); near(r.ciLo, c.lo, tag + ' lower'); near(r.ciHi, c.hi, tag + ' upper');
    near(r.stat, c.stat, tag + ' statistic'); assert.ok(Math.abs(r.p - c.p) <= 1e-9, tag + ' p'); near(r.tau2, c.tau2, tag + ' tau2');
    near(r.robust.se, c.rse, tag + ' sandwich SE'); near(r.robust.ciLo, c.rlo, tag + ' sandwich lower'); near(r.robust.ciHi, c.rhi, tag + ' sandwich upper');
    near(r.piLo, c.pilo, tag + ' PI lower'); near(r.piHi, c.pihi, tag + ' PI upper');
    assert.equal(r.studies.length, keep.length);
    r.studies.forEach((s, j) => {                      // rows 21, 22: weight j belongs to study keep[j]
      near(s.weight, c.w[j], `${tag} weight of study ${c.keep[j]}`, 1e-11);
      assert.equal(s.yi, D.y[keep[j]]);
      if (c.scheme === 'custom') assert.equal(s.a, D.w[keep[j]]);
    });
    if (c.tau2fixed !== null) { assert.equal(r.tau2, c.tau2fixed); assert.equal(r.tau2Fixed, true); }   // row 23
  }
});

test('row 23: the fixed tau^2 changes the standard error; rows 25, 26: Knapp-Hartung and sandwich differ from the classic interval', () => {
  const yi = D.y, vi = D.se.map((s) => s * s), base = { scheme: 'custom', weights: D.w, method: 'DL' };
  const a = U.fit(yi, vi, { ...base, tau2: 0.01 }), b = U.fit(yi, vi, { ...base, tau2: 4 });
  assert.ok(b.se > 5 * a.se, 'SE grows with the fixed tau^2');
  const sa = D.w.reduce((p, q) => p + q, 0);
  near(b.se, Math.sqrt(D.w.reduce((p, w, i) => p + w * w * (vi[i] + 4), 0)) / sa, 'SE by hand at tau2 = 4', 1e-13);
  const z = U.fit(yi, vi, { ...base, test: 'z' }), kh = U.fit(yi, vi, { ...base, test: 'knha' });
  assert.equal(z.mu, kh.mu);
  assert.ok(Math.abs(kh.ciLo - z.ciLo) > 1e-3 && Math.abs(kh.se - z.se) > 1e-4, 'Knapp-Hartung is not the classic interval');
  assert.ok(Math.abs(z.robust.se - z.se) > 1e-4, 'sandwich SE is not the model SE');
  assert.equal(kh.df, yi.length - 1); assert.equal(z.df, null);
});

test('rows 21, 22 (parser): a study with a missing effect is left out as a whole row, with a notice; the others keep their weights', () => {
  const line = (i, y) => `S${i + 1}; ${y}; ${D.se[i]}; ${D.n[i]}; ${D.w[i]}`;
  for (const bad of ['NA', '', 'n/a']) {
    const text = ['label; yi; sei; ni; weight'].concat(D.y.map((y, i) => line(i, i === 2 ? bad : y))).join('\n');
    const p = U.parse(text);
    assert.equal(p.error, null);
    assert.equal(p.rows.length, 8); assert.equal(p.rejected.length, 1); assert.equal(p.rejected[0].line, 4);
    assert.deepEqual(p.rows.map((r) => r.label), ['S1', 'S2', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9']);
    assert.deepEqual(p.rows.map((r) => r.weight), [3, 1, 1, 5, 9, 2, 6, 5]);
    assert.deepEqual(p.rows.map((r) => r.ni), [50, 40, 60, 120, 33, 45, 70, 90]);
    const ref = F.cases.find((c) => c.keep.join('') === '12456789' && c.scheme === 'custom' && c.method === 'DL' && c.test === 'z' && c.tau2fixed === null);
    const r = U.fit(p.rows.map((x) => x.yi), p.rows.map((x) => x.vi), { scheme: 'custom', method: 'DL', test: 'z', weights: p.rows.map((x) => x.weight) });
    near(r.mu, ref.b, 'estimate'); near(r.se, ref.se, 'SE');
    // the CSV export: study names beside their own weights, and no unlabelled result row (row 118)
    const csv = U.csv(p.rows, r).trim().split('\n');
    const studyLines = csv.slice(1).filter((l) => l.split(',')[1] === '');   // one table: study rows leave the result columns empty
    assert.deepEqual(studyLines.map((l) => l.split(',')[0]), p.rows.map((x) => x.label));
    assert.deepEqual(studyLines.map((l) => Number(l.split(',')[csv[0].split(',').indexOf('study_weight')])), [3, 1, 1, 5, 9, 2, 6, 5]);
    for (const l of csv.slice(1, 5)) assert.ok(l.split(',')[0].length > 3, 'result row has a label: ' + l);
    // the R code the panel shows carries the same eight studies and weights
    const code = U.rCode(p.rows, { scheme: 'custom', method: 'DL', test: 'z' });
    assert.match(code, /a = c\(3, 1, 1, 5, 9, 2, 6, 5\)/); assert.match(code, /"S1", "S2", "S4"/);
  }
});

test('neighbours: a missing weight or sample size is refused for the weighting that needs it, never guessed or shifted', () => {
  const rows = (w3, n3) => U.parse(['label; yi; sei; ni; weight'].concat(D.y.map((y, i) => `S${i + 1}; ${y}; ${D.se[i]}; ${i === 2 ? n3 : D.n[i]}; ${i === 2 ? w3 : D.w[i]}`)).join('\n')).rows;
  const fit = (r, scheme) => U.fit(r.map((x) => x.yi), r.map((x) => x.vi), { scheme, method: 'DL', test: 'z', ni: r.map((x) => (x.ni === null ? NaN : x.ni)), weights: r.map((x) => (x.weight === null ? NaN : x.weight)) });
  const noW = rows('', 80), noN = rows(4, 'NA');
  assert.equal(noW.length, 9); assert.equal(noW[2].weight, null);
  assert.throws(() => fit(noW, 'custom'), /weights need a number for every study/);
  assert.doesNotThrow(() => fit(noW, 'n'));
  assert.throws(() => fit(noN, 'n'), /positive sample size for every study/);
  assert.doesNotThrow(() => fit(noN, 'custom'));
  // without a heading the fourth value is the sample size, never the weight: "label, effect, SE, 3" must not weight by 3
  const p = U.parse(D.y.map((y, i) => `S${i + 1}, ${y}, ${D.se[i]}, ${D.w[i]}`).join('\n'));
  assert.ok(p.rows.every((r) => r.weight === null) && p.rows.every((r, i) => r.ni === D.w[i]));
  // reordering the rows moves every weight with its study: same pooled result
  const order = [8, 3, 0, 6, 1, 7, 2, 5, 4], f = (idx) => U.fit(idx.map((i) => D.y[i]), idx.map((i) => D.se[i] ** 2), { scheme: 'custom', method: 'REML', test: 'knha', weights: idx.map((i) => D.w[i]) });
  const a = f([0, 1, 2, 3, 4, 5, 6, 7, 8]), b = f(order);
  near(b.mu, a.mu, 'estimate after reordering', 1e-12); near(b.se, a.se, 'SE after reordering', 1e-12);
  order.forEach((i, j) => near(b.studies[j].weight, a.studies[i].weight, 'weight after reordering', 1e-12));
});
