// Related-package register, lane dta: neighbour found while probing "all studies identical" (not a register row).
// The Rutter-Gatsonis SROC slope is sqrt(Psi11 / Psi22), the HSROC shape is beta = ln(sd2 / sd1), and the AUC is the
// area under that line. When the between-study variances are estimated as zero they come out as rounding noise
// (1e-10 to 1e-19), and their ratio is noise too: the same study entered 5, 6, 8 or 12 times gives beta from -2.2
// to 1.3 and an "AUC" from 0.63 to 0.90. mada computes the same ratio, so the numbers stay; the engine now flags
// the fit (srocUnidentified) and dta-sroc and hsroc say that curve, beta and AUC are not identified.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');
const rep = (k, tp, fp, fn, tn) => Array.from({ length: k }, () => ({ tp, fp, fn, tn }));

test('the fault: one study entered k times gives an AUC that depends on k (rounding noise)', () => {
  const aucs = [5, 6, 8, 12].map((k) => B.fit(rep(k, 50, 10, 50, 90)).auc.rg[0]);
  // every one of these data sets is the single point (FPR 0.1, sensitivity 0.5): no curve through it is preferred
  assert.ok(Math.max(...aucs) - Math.min(...aucs) > 0.05, `AUCs ${aucs.map((v) => v.toFixed(3))}`);
});

test('identical studies: the fit is flagged srocUnidentified', () => {
  for (const k of [5, 6, 8, 12]) for (const s of [[80, 40, 20, 160], [50, 10, 50, 90], [9, 1, 1, 9]]) {
    const f = B.fit(rep(k, ...s));
    assert.ok(f.Psi[0][0] < 1e-6 && f.Psi[1][1] < 1e-6, 'between-study variances are zero to rounding');
    assert.equal(f.srocUnidentified, true, `k = ${k}, study ${s}`);
  }
});

test('the six mada example data sets and the generic example are not flagged', () => {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(readFileSync(new URL('../../../../dta-sroc/example-datasets.js', import.meta.url), 'utf8'), ctx);
  for (const [name, ex] of Object.entries(ctx.window.DTA_EXAMPLES)) {
    const rows = ex.data.split('\n').map((l) => { const p = l.split(',').map((v) => v.trim()); return { tp: +p[1], fp: +p[2], fn: +p[3], tn: +p[4] }; });
    for (const method of ['reml', 'ml']) assert.equal(B.fit(rows, { method }).srocUnidentified, false, name + ' ' + method);
  }
  assert.equal(B.fit(rep(6, 80, 40, 20, 160), { method: 'fixed' }).srocUnidentified, false, 'fixed effect: no curve at all');
});

// Second review (REVIEW_C #1644, nits 1, 2 and 4). The flag is not about identical studies: in ordinary simulated
// sets of 6 studies with NO true heterogeneity it fires in about a third (reviewer 539 of 1500; own run 1320 of 4000).
// So the note must describe what is true for each case and must not speak of "identical studies":
//   both variances zero     -> slope sqrt(Psi11/Psi22) is 0/0: curve, beta and AUC are not identified from the data;
//   only one variance zero  -> the line is practically flat (sensitivity) or vertical (false-positive rate); the AUC
//                              is the area under that line and is not noise; only beta has no finite value.
// "Only one" needs the other variance to be clearly above zero (more than a thousandth of the mean within-study
// variance); a variance that is merely just above the zero threshold is still noise, so that fit counts as "both".
const FP = [[5, 95], [20, 80], [40, 60], [10, 90], [30, 70], [50, 50]];
const SAME_SENS = FP.map(([a, b]) => ({ tp: 80, fn: 20, fp: a, tn: b }));   // sensitivity 0.8 in every study, FPR 0.05 to 0.5
const SAME_FPR = FP.map(([a, b]) => ({ tp: 100 - a, fn: a, fp: 20, tn: 80 })); // FPR 0.2 in every study, sensitivity 0.5 to 0.95
const ORDINARY = [[80, 12, 20, 88], [70, 25, 30, 75], [85, 9, 15, 91], [78, 18, 22, 82], [74, 21, 26, 79], [82, 14, 18, 86]].map((a) => ({ tp: a[0], fp: a[1], fn: a[2], tn: a[3] }));

test('the fit says which variance is zero: both, sensitivity, fpr, or none', () => {
  for (const method of ['reml', 'ml']) {
    assert.equal(B.fit(rep(6, 50, 10, 50, 90), { method }).srocZeroVariance, 'both');
    assert.equal(B.fit(SAME_SENS, { method }).srocZeroVariance, 'sensitivity');
    assert.equal(B.fit(SAME_FPR, { method }).srocZeroVariance, 'fpr');
    const o = B.fit(ORDINARY, { method });
    assert.equal(o.srocZeroVariance, null); assert.equal(o.srocUnidentified, false); assert.equal(o.srocNote, '');
  }
  const fx = B.fit(SAME_SENS, { method: 'fixed' });
  assert.equal(fx.srocZeroVariance, null); assert.equal(fx.srocNote, '');
});

test('both variances zero: the note says "not identified from the data", and does not speak of identical studies', () => {
  const note = B.fit(rep(6, 50, 10, 50, 90)).srocNote;
  assert.match(note, /^Both between-study variances are estimated as zero/);
  assert.match(note, /common with few studies/);
  assert.match(note, /does not mean (that )?the studies are identical/);
  assert.match(note, /zero divided by zero/);
  assert.match(note, /the curve, its shape β and the AUC are not identified from the data/);
  assert.match(note, /can change with small changes in the data/);
  assert.match(note, /Report the summary point only\.$/);
  assert.doesNotMatch(note, /order or number of identical studies/);
});

test('only the sensitivity variance is zero: flat line, AUC is not noise, only β is not identified', () => {
  const f = B.fit(SAME_SENS), note = f.srocNote;
  // what is true here, by hand: every study has sensitivity 0.8, so the line is flat at 0.8 and the mada-rule AUC is
  // 0.8 * 98/99 (trapezoid over FPR 0.01..0.99 divided by 99)
  assert.ok(f.srocSlope < 1e-6 && Math.abs(f.sens - 0.8) < 1e-9 && Math.abs(f.auc.rg[0] - 0.8 * 98 / 99) < 1e-7, `${f.srocSlope} ${f.sens} ${f.auc.rg[0]}`);
  // the AUC does not move when the data move a little; beta is far from any finite shape
  const g = B.fit(SAME_SENS.map((r, i) => (i ? r : { ...r, fp: r.fp + 1e-6 })));
  assert.ok(Math.abs(g.auc.rg[0] - f.auc.rg[0]) < 1e-7 && Math.abs(f.hsroc.beta) > 10);
  assert.match(note, /^The between-study variance of logit sensitivity is estimated as zero/);
  assert.match(note, /common with few studies/);
  assert.match(note, /practically a flat line at the pooled sensitivity/);
  assert.match(note, /The AUC shown is the area under that line and is not rounding noise/);
  assert.match(note, /shape β has no finite value/);
  assert.doesNotMatch(note, /AUC are not identified|identical/);
});

test('only the false-positive-rate variance is zero: vertical line, AUC is not noise, only β is not identified', () => {
  const f = B.fit(SAME_FPR), note = f.srocNote;
  assert.ok(f.srocSlope > 1e6 && Math.abs(f.spec - 0.8) < 1e-9, `${f.srocSlope} ${f.spec}`);
  const g = B.fit(SAME_FPR.map((r, i) => (i ? r : { ...r, tp: r.tp + 1e-6 })));
  assert.ok(Math.abs(g.auc.rg[0] - f.auc.rg[0]) < 1e-6 && Math.abs(f.hsroc.beta) > 10);
  assert.match(note, /^The between-study variance of logit false-positive rate is estimated as zero/);
  assert.match(note, /practically a vertical line at the pooled false-positive rate/);
  assert.match(note, /The AUC shown is the area under that line and is not rounding noise/);
  assert.match(note, /shape β has no finite value/);
  assert.doesNotMatch(note, /AUC are not identified|identical/);
});

test('ordinary studies with no true heterogeneity are often flagged (so the wording must fit them)', () => {
  // seeded simulation: 6 studies, sensitivity 0.8 and FPR 0.15 in every study, group sizes 30 to 149
  let seed = 20261224;
  const u = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const binom = (n, p) => { let x = 0; for (let i = 0; i < n; i++) if (u() < p) x++; return x; };
  let flagged = 0, identical = 0; const N = 300, kinds = { both: 0, sensitivity: 0, fpr: 0 };
  for (let s = 0; s < N; s++) {
    const rows = Array.from({ length: 6 }, () => { const n1 = 30 + Math.floor(u() * 120), n0 = 30 + Math.floor(u() * 120), tp = binom(n1, 0.8), fp = binom(n0, 0.15); return { tp, fp, fn: n1 - tp, tn: n0 - fp }; });
    const f = B.fit(rows);
    if (!f.srocUnidentified) continue;
    flagged++; kinds[f.srocZeroVariance]++;
    if (rows.every((r) => r.tp === rows[0].tp && r.fp === rows[0].fp && r.fn === rows[0].fn && r.tn === rows[0].tn)) identical++;
  }
  assert.ok(flagged / N > 0.2 && flagged / N < 0.5, `flagged ${flagged} of ${N}: ${JSON.stringify(kinds)}`);
  assert.equal(identical, 0, 'none of the flagged sets has identical studies');
  assert.ok(kinds.both > 10 * (kinds.sensitivity + kinds.fpr), JSON.stringify(kinds));
});

test('hsroc page prints the note of the fit for each case; dta-sroc pushes the same note into its Notes box', () => {
  const p = loadPage('hsroc/index.html', { shared: ['shared/upper-tail.js', 'shared/threshold-screen.js', 'shared/dta-bivariate.js'], pick: (s) => s.includes('"hsroc-v1"') });
  const csv = (rows) => rows.map((r, i) => `S${i + 1}, ${r.tp}, ${r.fp}, ${r.fn}, ${r.tn}`).join('\n');
  const shown = (rows) => { p.ctx.__almRestore({ data: csv(rows), title: 't' }); return text(p.el('summary-wrap').innerHTML); };
  assert.match(shown(rep(6, 50, 10, 50, 90)), /Both between-study variances are estimated as zero.*not identified from the data.*Report the summary point only\./);
  assert.match(shown(SAME_SENS), /variance of logit sensitivity is estimated as zero.*flat line.*not rounding noise/);
  assert.match(shown(SAME_FPR), /variance of logit false-positive rate is estimated as zero.*vertical line.*not rounding noise/);
  assert.doesNotMatch(shown(ORDINARY), /estimated as zero/);
  for (const rows of [rep(6, 50, 10, 50, 90), SAME_SENS, SAME_FPR]) assert.ok(shown(rows).includes(B.fit(rows, { method: 'ml' }).srocNote), 'the page prints fit.srocNote verbatim');
  const html = readFileSync(new URL('../../../../dta-sroc/index.html', import.meta.url), 'utf8');
  assert.match(html, /if \(b && b\.srocUnidentified\) extras\.push\(b\.srocNote\);/);
  assert.doesNotMatch(html + p.html, /order or number of identical studies/);
});
