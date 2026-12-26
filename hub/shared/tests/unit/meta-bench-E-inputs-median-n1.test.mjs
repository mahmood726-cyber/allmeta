// Test bench from the audit of the R package meta (register rows 62 and 65): mean and SD from median, quartiles, range.
//   62  metamean()/metacont(): if any study has n = 1 the Wan (2014) table lookup shifts, and the SDs estimated from
//       median and IQR land on the wrong studies. meta 8.3-0 (webR) shows it on the 120 random studies of the fixture:
//       "meta_sd_all" (one call) differs from "meta_sd_alone" (one study per call) by up to 0.84, and n = 1 studies
//       receive another study's SD.
//   65  metacont(approx.sd.c = "iqr.range") stops when the control median is not given.
// Page analogue: median-to-mean, batch panel (fivenum-batch.js, a port of metafor::conv.fivenum). Reference: metafor
// 4.8-0 conv.fivenum(test = FALSE), every study in one call and each study in a call of its own (identical in R).
// Made by meta-bench-E-inputs-median-n1.R. Pins that the page does not show these specific faults on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const B = require('../../../../median-to-mean/fivenum-batch.js');
const R = JSON.parse(readFileSync(new URL('../fixtures/meta-bench-E-inputs-median-n1.json', import.meta.url), 'utf8'));
const K = R.n.length;
const cell = (x) => (x === null ? '' : String(x));
const csv = (idx) => 'study,n,min,q1,median,q3,max\n' + idx.map((i) => ['S' + i, R.n[i], cell(R.min[i]), cell(R.q1[i]), cell(R.median[i]), cell(R.q3[i]), cell(R.max[i])].join(',')).join('\n');
const run = (idx) => { const p = B.parseStudies(csv(idx)); assert.ok(!p.error && p.rowErrors.length === 0, JSON.stringify(p.error || p.rowErrors)); return B.analyse(p.studies, { test: false }).rows; };
const same = (a, b) => (Number.isNaN(a) && Number.isNaN(b)) || a === b || (a == null && b == null);

test('fixture: meta 8.3-0 assigns IQR-based SDs to the wrong studies when n = 1 is present (row 62)', () => {
  assert.equal(R.meta, '8.3.0'); assert.equal(R.metafor, '4.8.0'); assert.equal(K, 120);
  assert.ok(R.n.filter((n) => n === 1).length >= 5 && R.n.filter((n) => n >= 5).length >= 60);
  let worst = 0, n1 = 0;
  for (let i = 0; i < K; i++) {
    const a = R.meta_sd_all[i], b = R.meta_sd_alone[i];
    if (a !== null && b !== null) worst = Math.max(worst, Math.abs(a - b));
    if (R.n[i] === 1 && R.case[i] === 2 && a !== null) n1++;
  }
  assert.ok(worst > 0.5, 'R reference no longer shows the misassignment'); assert.ok(n1 >= 1);
  // metafor, the page's reference, has no such dependence
  for (let i = 0; i < K; i++) { assert.ok(same(R.mean_all[i], R.mean_alone[i])); assert.ok(same(R.sd_all[i], R.sd_alone[i])); }
});

test('row 62: every study of a mixed batch (n = 1 to 1000) gets its own mean and SD, equal to conv.fivenum', () => {
  const rows = run([...Array(K).keys()]);
  let checked = 0;
  rows.forEach((row, i) => {
    assert.equal(row.study, 'S' + i); assert.equal(row.n, R.n[i]);
    if (R.n[i] < 5) { assert.ok(row.excluded && !Number.isFinite(row.mean) && !Number.isFinite(row.sd), `S${i} n=${R.n[i]} must carry no estimate`); assert.match(row.notes.join(' '), /n < 5/); return; }
    for (const [k, ref] of [['mean', R.mean_alone[i]], ['sd', R.sd_alone[i]]]) {
      if (ref === null) assert.ok(!Number.isFinite(row[k]), `S${i} ${k}`);
      else { assert.ok(Math.abs(row[k] - ref) <= 1e-12 * Math.max(1, Math.abs(ref)), `S${i} n=${R.n[i]} ${k}: page ${row[k]} vs R ${ref}`); checked++; }
    }
  });
  assert.ok(checked >= 150);
});

test('row 62: a study keeps the same estimate alone, with the small-n studies removed, and in any row order', () => {
  const all = run([...Array(K).keys()]);
  const big = [...Array(K).keys()].filter((i) => R.n[i] >= 5);
  const cut = run(big);
  big.forEach((i, j) => { assert.ok(same(cut[j].mean, all[i].mean) && same(cut[j].sd, all[i].sd), `S${i} changes when n < 5 rows are removed`); });
  const rev = run([...Array(K).keys()].reverse());
  for (let i = 0; i < K; i++) assert.ok(same(rev[K - 1 - i].mean, all[i].mean) && same(rev[K - 1 - i].sd, all[i].sd), `S${i} changes with row order`);
  for (const i of big.slice(0, 25)) { const one = run([i])[0]; assert.ok(same(one.mean, all[i].mean) && same(one.sd, all[i].sd), `S${i} alone`); }
});

test('row 65: a five-number row without its median is not a crash: SD as conv.fivenum, no mean, the other rows unaffected', () => {
  // R 4.5.1 / metafor 4.8-0: conv.fivenum(min=c(1,2), q1=c(4,5), median=c(NA,6), q3=c(6,7), max=c(9,9), n=c(20,30))
  //   -> mean NA, 5.926758 ; sd 1.979101, 1.659919
  const p = B.parseStudies('study,n,min,q1,median,q3,max\nA,20,1,4,,6,9\nB,30,2,5,6,7,9');
  assert.equal(p.rowErrors.length, 0);
  const r = B.analyse(p.studies, {}).rows;
  assert.ok(!Number.isFinite(r[0].mean)); assert.ok(Math.abs(r[0].sd - 1.979101) < 5e-7);
  assert.ok(Math.abs(r[1].mean - 5.926758) < 5e-7); assert.ok(Math.abs(r[1].sd - 1.659919) < 5e-7);
  // only a median, or nothing usable: named, no number
  const q = B.parseStudies('study,n,min,q1,median,q3,max\nH,10,,,3,,\nI,10,1,,,,5');
  const [h, i] = B.analyse(q.studies, {}).rows;
  assert.ok(!Number.isFinite(h.mean) && !Number.isFinite(h.sd)); assert.match(h.notes.join(' '), /no estimate/);
  assert.ok(!Number.isFinite(i.mean), 'range without a median: no mean');
});

test('neighbours: n missing, zero, negative or with a decimal comma is refused by line; nothing shifts', () => {
  const p = B.parseStudies('study,n,q1,median,q3\nA,,4,5,6\nB,0,4,5,6\nC,-3,4,5,6\nD,NA,4,5,6\nE,10,4,5,6\nF,1e2,4,5,6');
  assert.deepEqual(p.rowErrors.map((e) => e.line), [2, 3, 4, 5]);
  const r = B.analyse(p.studies, { test: false }).rows;
  assert.deepEqual(r.map((x) => x.study), ['E', 'F']);
  assert.ok(Math.abs(r[0].sd - 1.720007) < 5e-7 && Math.abs(r[1].sd - 1.504410) < 5e-7);   // conv.fivenum(q1=4, median=5, q3=6, n=c(10,100))
  const semi = B.parseStudies('study;n;q1;median;q3\nA;10;4,5;5,5;6,5');
  assert.match(semi.rowErrors[0].message, /decimal comma '4,5' refused/);
});
