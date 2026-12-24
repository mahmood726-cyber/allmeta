// Test bench from the audit of the R package meta (register rows 43, 44, 45, 114): absolute effects.
//   43   print(nnt()) shows the control risk under the heading p.e (experimental risk): RR 0.5, p.c 0.2 prints
//        p.e = 0.2000, the true value is 0.1. meta 8.3-0 (webR) prints exactly that (fixture key row43_print).
//   114  impossible risks are accepted without warning: nnt(3, p.c = 0.5, sm = "RR") returns NNT = -1, i.e. an
//        experimental risk of 150% (fixture key row114_nnt).
//   44, 45 (direction flag for one confidence limit; default baseline risk taken from excluded studies): the page has
//        no NNT, no small.values switch and no default baseline risk (the assumed risk is always typed), so these
//        two are not applicable; the test below pins that nothing is filled in without an assumed risk.
// Page analogue: grade-sof, "Compute from effect" (corresponding risk per 1,000 with its interval).
// Reference (fixtures/meta-bench-E-inputs-absolute-risk.json, made by meta-bench-E-inputs-absolute-risk.R): the
// Cochrane Handbook 15.4.4 formulas evaluated in R for 60 random cases (RR, OR, HR, RD); for RR and OR the point
// value is cross-checked against meta::nnt through p.e = p.c - 1/NNT (agreement 6e-17).
// Pins that the page does not show these specific faults on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage } from './helpers/page-vm.mjs';

const R = JSON.parse(readFileSync(new URL('../fixtures/meta-bench-E-inputs-absolute-risk.json', import.meta.url), 'utf8'));
const page = loadPage('grade-sof/index.html', { shared: ['shared/ma-pooled-v1.js'], pick: (s) => s.includes('"grade-sof-v1"') && s.includes('function outcomeFromPooled') });
const abs = (o) => page.ctx.__almSofAbs(o);
const per1000 = (x) => Math.round(x * 1000);

test('fixture: meta 8.3-0 shows register rows 43 and 114', () => {
  assert.equal(R.meta, '8.3.0');
  assert.match(R.row43_print, /0\.5 0\.2 10\.0000 0\.2000/);   // p.e printed as 0.2000 for RR 0.5, p.c 0.2
  assert.equal(R.row114_nnt, -1);
  assert.equal(R.type.length, 60);
});

test('row 43: the corresponding (experimental) risk is the experimental risk, not the control risk', () => {
  assert.equal(abs({ assumed: '0.2', effectType: 'RR', effect: '0.5', ciLo: '0.3', ciHi: '0.8' }), '100 per 1,000 (60 to 160)');
  assert.equal(abs({ assumed: '200 per 1,000', effectType: 'RR', effect: '0.5', ciLo: '0.3', ciHi: '0.8' }), '100 per 1,000 (60 to 160)');
  assert.equal(abs({ assumed: '20%', effectType: 'RR', effect: '0.5', ciLo: '0.3', ciHi: '0.8' }), '100 per 1,000 (60 to 160)');
});

test('60 random cases: point and both limits equal the Handbook formulas evaluated in R (RR/OR also via meta::nnt)', () => {
  let shown = 0, refused = 0;
  for (let i = 0; i < R.type.length; i++) {
    const o = { assumed: String(R.pc[i]), effectType: R.type[i], effect: String(R.est[i]), ciLo: String(R.lo[i]), ciHi: String(R.hi[i]) };
    const got = abs(o), v = [R.pe[i], R.pe_lo[i], R.pe_hi[i]];
    if (v.some((x) => x < 0 || x > 1)) { assert.equal(got, null, `case ${i}: impossible risk ${v} must not be shown`); refused++; continue; }
    const a = Math.min(v[1], v[2]), b = Math.max(v[1], v[2]);
    assert.equal(got, `${per1000(v[0])} per 1,000 (${per1000(a)} to ${per1000(b)})`, `case ${i} ${JSON.stringify(o)}`);
    if (R.pe_meta_nnt[i] !== null) assert.ok(Math.abs(R.pe_meta_nnt[i] - v[0]) < 1e-12);
    // the same assumed risk written per 1,000 and as a percentage gives the same answer
    assert.equal(abs({ ...o, assumed: (R.pc[i] * 1000).toFixed(0) + ' per 1,000' }), got, `case ${i} per 1,000`);
    assert.equal(abs({ ...o, assumed: (R.pc[i] * 100).toFixed(1) + '%' }), got, `case ${i} percent`);
    shown++;
  }
  assert.ok(shown >= 50 && refused >= 1, `${shown} shown, ${refused} refused`);
});

test('row 114: a relative effect that implies a risk above 100% or below 0 is not turned into a number', () => {
  for (const o of [
    { assumed: '0.5', effectType: 'RR', effect: '3', ciLo: '2', ciHi: '4' },          // meta: NNT -1, no warning
    { assumed: '0.5', effectType: 'RR', effect: '1.5', ciLo: '1.2', ciHi: '2.5' },    // only the upper limit is impossible
    { assumed: '200 per 1,000', effectType: 'RD', effect: '-0.3', ciLo: '-0.4', ciHi: '-0.1' },
    { assumed: '900 per 1,000', effectType: 'RD', effect: '0.05', ciLo: '0.01', ciHi: '0.15' },
    { assumed: '200 per 1,000', effectType: 'RD', effect: '-5', ciLo: '-10', ciHi: '2' },   // a risk difference typed in percentage points
  ]) assert.equal(abs(o), null, JSON.stringify(o));
  // odds ratios and hazard ratios cannot leave 0..1
  assert.equal(abs({ assumed: '0.5', effectType: 'OR', effect: '3', ciLo: '2', ciHi: '4' }), '750 per 1,000 (667 to 800)');
  assert.equal(abs({ assumed: '0.5', effectType: 'HR', effect: '3', ciLo: '2', ciHi: '4' }), '875 per 1,000 (750 to 938)');
});

test('rows 44, 45: nothing is computed without a typed assumed risk; limits entered in either order give one interval', () => {
  for (const assumed of ['', 'high', '20', '100%', '0', '1 in 5']) assert.equal(abs({ assumed, effectType: 'RR', effect: '0.5', ciLo: '0.3', ciHi: '0.8' }), null, assumed);
  assert.equal(abs({ assumed: '0.2', effectType: 'RR', effect: '0.5', ciLo: '0.8', ciHi: '0.3' }), '100 per 1,000 (60 to 160)');
  for (const t of ['MD', 'SMD', '']) assert.equal(abs({ assumed: '0.2', effectType: t, effect: '0.5', ciLo: '0.3', ciHi: '0.8' }), null);
  assert.equal(abs({ assumed: '0.2', effectType: 'RR', effect: '0.5', ciLo: '', ciHi: '0.8' }), null);
  assert.equal(abs({ assumed: '0.2', effectType: 'RR', effect: '-0.5', ciLo: '0.3', ciHi: '0.8' }), null);
});
