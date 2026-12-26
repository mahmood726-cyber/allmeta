// Pins: effect-size-converter (conversion table and Derive), Pairwise Pro and HTA against fault classes registered
// for the R packages esc, compute.es and metavcov (related_packages_register.csv). Each test runs the shipped page
// code and compares it with a value worked out here from the textbook formula; nothing is copied from page output.
// They pass on main: the pages do not show these specific faults on the tested inputs.
//   161 (metavcov)  Hedges' g = d * J, not d / J
//   101 (esc)       SE of g = J * SE of d (variance times J^2)
//   88  (esc)       t to d uses both group sizes: d = t * sqrt(1/n1 + 1/n2)
//   107 (esc)       an F statistic has no direction; a p-value takes the sign of the entered estimate
//   224 (compute.es) the sign of t is kept
//   225 (compute.es) values are returned unrounded (n = 2000 per arm must not give a variance of 0)
//   231 (compute.es) a level of 0.95 is not read as 0.95 per cent
//   neighbours: mirror symmetry in the sign, and results that do not change with the unit of the outcome
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { page, EA, rd, near, exactJ } from './_relpkg-conv-helpers.mjs';

const Z = 1.959963984540054;

test('row 161, 101: d = 0.5 with 20 per arm becomes g = 0.5 J(38) = 0.4901 (below d), and its SE is J times the SE of d', () => {
  const J = exactJ(38);                       // 0.98011...
  near(J, 0.9801104, 1e-6);
  const p = page(), rows = p.convert({ 'in-type': 'SMD', 'in-est': 0.5, 'in-se': 0.2, 'der-n1': 20, 'der-n2': 20 });
  const g = p.row(rows, "SMD (Hedges' g)");
  near(g.point, 0.5 * J, 1e-10); near(g.se, 0.2 * J, 1e-10);
  assert.ok(Math.abs(g.point) < 0.5, 'the correction moves g towards zero');            // metavcov gave 0.510
  near(g.lo, 0.5 * J - Z * 0.2 * J, 1e-10); near(g.hi, 0.5 * J + Z * 0.2 * J, 1e-10);     // the interval is scaled too
  // entered as g: the recovered d is g / J and the correction is not applied twice
  const back = p.convert({ 'in-type': 'SMD', 'in-smd-kind': 'g', 'in-est': 0.5 * J, 'in-se': 0.2 * J, 'der-n1': 20, 'der-n2': 20 });
  near(p.row(back, "SMD (Cohen's d, recovered)").point, 0.5, 1e-10);
  near(p.row(back, "SMD (Cohen's d, recovered)").se, 0.2, 1e-10);
  near(p.row(back, "SMD (Hedges' g)").point, 0.5 * J, 1e-12);
});

test('row 88, 224: Derive from t = -2.5 with groups of 20 and 100 gives d = -0.612 (not the equal-groups -0.456)', () => {
  const p = page(), rows = p.derive({ 'in-type': 'SMD', 'der-t': -2.5, 'der-n1': 20, 'der-n2': 100 });
  const d = -2.5 * Math.sqrt(1 / 20 + 1 / 100), J = exactJ(118), g = d * J;
  near(d, -0.6123724, 1e-6);
  near(p.row(rows, "SMD (Cohen's d, recovered)").point, d, 1e-10);
  near(p.row(rows, "SMD (Hedges' g)").point, g, 1e-10);
  assert.ok(p.row(rows, "SMD (Hedges' g)").point < 0, 'the sign of t is kept');
  // the SE the page states for the derived g: metafor escalc SMD, vtype "LS"
  near(p.row(rows, "SMD (Hedges' g)").se, Math.sqrt(1 / 20 + 1 / 100 + g * g / (2 * 120)), 1e-10);
  // mirror: t = +2.5 gives the same numbers with the opposite sign
  const up = page().derive({ 'in-type': 'SMD', 'der-t': 2.5, 'der-n1': 20, 'der-n2': 100 });
  near(up.find(r => r.scale === "SMD (Hedges' g)").point, -g, 1e-12);
  // swapping the two group sizes does not change d
  const sw = page().derive({ 'in-type': 'SMD', 'der-t': -2.5, 'der-n1': 100, 'der-n2': 20 });
  near(sw.find(r => r.scale === "SMD (Hedges' g)").point, g, 1e-12);
});

test('row 107: F = 6.25 without a direction is refused; with a direction it equals t = -2.5 or +2.5', () => {
  const p = page();
  assert.equal(p.derive({ 'in-type': 'SMD', 'der-f': 6.25, 'der-n1': 20, 'der-n2': 20 }).length, 0);
  assert.match(p.warn(), /no direction/);
  const neg = p.derive({ 'in-type': 'SMD', 'der-f': 6.25, 'der-f-sign': -1, 'der-n1': 20, 'der-n2': 20 });
  const pos = p.derive({ 'in-type': 'SMD', 'der-f': 6.25, 'der-f-sign': 1, 'der-n1': 20, 'der-n2': 20 });
  const d = 2.5 * Math.sqrt(2 / 20);
  near(p.row(neg, "SMD (Cohen's d, recovered)").point, -d, 1e-10);
  near(p.row(pos, "SMD (Cohen's d, recovered)").point, d, 1e-10);
  assert.throws(() => EA.fromF(6.25, 20, 20), /no direction/);
  assert.throws(() => EA.fromF(6.25, 20, 20, 0), /no direction/);
  assert.throws(() => EA.fromF(-1, 20, 20, 1), RangeError);
});

test('row 107: a two-sided p-value gives only the SE; the estimate keeps its sign', () => {
  const p = page();
  for (const est of [-0.5, 0.5]) {
    const rows = p.derive({ 'in-type': 'SMD', 'in-est': est, 'der-p': 0.05 });
    const r = p.row(rows, "SMD (Cohen's d)");
    assert.equal(r.point, est);
    near(r.se, 0.5 / Z, 1e-9);               // |estimate| / qnorm(1 - p/2), and qnorm(0.975) = 1.959964
  }
  // a ratio: the SE is on the log scale and the ratio itself is unchanged
  const rows = p.derive({ 'in-type': 'OR', 'in-est': 0.5, 'der-p': 0.05, 'der-scale': 'log' });
  assert.equal(p.row(rows, 'OR').point, 0.5); near(p.row(rows, 'OR').se, Math.log(2) / Z, 1e-9);
});

test('row 231: a level typed as 0.95 is refused; 95 and 90 give (upper - lower) / (2 z)', () => {
  const p = page();
  assert.equal(p.derive({ 'in-type': 'MD', 'in-est': 1, 'der-lo': 0.5, 'der-hi': 1.5, 'der-level': 0.95 }).length, 0);
  assert.match(p.warn(), /percentage/);
  near(p.row(p.derive({ 'in-type': 'MD', 'in-est': 1, 'der-lo': 0.5, 'der-hi': 1.5, 'der-level': 95 }), 'MD').se, 1 / (2 * Z), 1e-12);
  // qnorm(0.95) = 1.6448536269514722 (tables: 1.645)
  near(p.row(p.derive({ 'in-type': 'MD', 'in-est': 1, 'der-lo': 0.5, 'der-hi': 1.5, 'der-level': 90 }), 'MD').se, 1 / (2 * 1.6448536269514722), 1e-9);
  for (const bad of [0, 100, 195, -5, 'abc']) {
    assert.equal(p.derive({ 'in-type': 'MD', 'in-est': 1, 'der-lo': 0.5, 'der-hi': 1.5, 'der-level': bad }).length, 0, 'level ' + bad);
    assert.match(p.warn(), /level/i);
  }
});

test('row 225: 2000 per arm: the variance and every exported value keep full precision', () => {
  const p = page(), rows = p.derive({ 'in-type': 'SMD', 'der-t': 3.1622776601683795, 'der-n1': 2000, 'der-n2': 2000 });
  const d = 3.1622776601683795 * Math.sqrt(2 / 2000), g = d * exactJ(3998);             // d = 0.1
  near(d, 0.1, 1e-12);
  const row = p.row(rows, "SMD (Hedges' g)"), v = 1 / 2000 + 1 / 2000 + g * g / 8000;    // 0.00100125: compute.es returned 0
  near(row.se * row.se, v, 1e-10);
  assert.ok(row.se * row.se > 0.001 && row.se * row.se < 0.0011);
  const out = p.window.__almResults();
  const ex = out.rows.find(r => r.scale === "SMD (Hedges' g)");
  assert.equal(ex.point, row.point); assert.equal(ex.se, row.se);
  assert.notEqual(ex.se, Number(ex.se.toFixed(2)));                                     // not cut to 2 decimals
  assert.notEqual(ex.point, Number(ex.point.toFixed(2)));
});

test('neighbour: the SMD does not change with the unit of the outcome (x 1e-4, x 1e3), and the sign mirrors', () => {
  const p = page();
  const base = p.convert({ 'in-type': 'MD', 'in-est': 5, 'in-se': 1.2, 'ctx-sd': 10 });
  near(p.row(base, "SMD (Cohen's d, uncorrected)").point, 0.5, 1e-12);
  near(p.row(base, "SMD (Cohen's d, uncorrected)").se, 0.12, 1e-12);
  for (const k of [1e-4, 1e3]) {
    const r = p.row(p.convert({ 'in-type': 'MD', 'in-est': 5 * k, 'in-se': 1.2 * k, 'ctx-sd': 10 * k }), "SMD (Cohen's d, uncorrected)");
    near(r.point, 0.5, 1e-12); near(r.se, 0.12, 1e-12); near(r.lo, 0.5 - Z * 0.12, 1e-12);
  }
  // SMD to MD scales exactly with the SD: SE = SD * sqrt(1/n1 + 1/n2)
  for (const k of [1e-4, 1, 1e3]) {
    const r = p.row(p.convert({ 'in-type': 'SMD', 'in-est': -0.4, 'in-se': 0.2, 'ctx-sd': 8 * k, 'der-n1': 12, 'der-n2': 15 }), 'MD');
    near(r.point / k, -3.2, 1e-12); near(r.se / k, 8 * Math.sqrt(1 / 12 + 1 / 15), 1e-12);
  }
  const a = p.convert({ 'in-type': 'SMD', 'in-est': 0.7, 'in-se': 0.25, 'der-n1': 9, 'der-n2': 8 });
  const b = p.convert({ 'in-type': 'SMD', 'in-est': -0.7, 'in-se': 0.25, 'der-n1': 9, 'der-n2': 8 });
  near(p.row(a, "SMD (Hedges' g)").point, -p.row(b, "SMD (Hedges' g)").point, 1e-15);
  near(p.row(a, "SMD (Hedges' g)").lo, -p.row(b, "SMD (Hedges' g)").hi, 1e-15);
  near(p.row(a, 'OR (logit approximation)').point, 1 / p.row(b, 'OR (logit approximation)').point, 1e-12);
});

// ---- other pages that form Hedges' g from two groups ----
function fnSrc(src, name) {
  const m = new RegExp('function\\s+' + name + '\\s*\\(').exec(src); assert.ok(m, name);
  let p = m.index + m[0].length - 1, d = 0;
  for (;; p++) { if (src[p] === '(') d++; else if (src[p] === ')') { d--; if (!d) break; } }
  let j = src.indexOf('{', p); d = 0;
  for (;; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (!d) break; } }
  return src.slice(m.index, j + 1);
}
for (const file of ['Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html']) {
  test(`row 161, 224: ${file.split('/')[0]} calculateSMD multiplies by the correction and keeps the sign`, () => {
    const c = vm.createContext({ Math });
    vm.runInContext(fnSrc(rd(file), 'calculateSMD'), c);
    // means 12 and 10, SDs 4 and 4, 20 per arm: d = 0.5; the page uses the approximation J = 1 - 3/(4 m - 1)
    const r = vm.runInContext('calculateSMD(12, 4, 20, 10, 4, 20)', c), Japprox = 1 - 3 / (4 * 38 - 1);
    near(r.yi, 0.5 * Japprox, 1e-12);
    assert.ok(r.yi < 0.5 && Math.abs(r.yi - 0.5 * exactJ(38)) < 2e-5, 'below d, and within 2e-5 of the exact factor');
    near(r.vi, 1 / 20 + 1 / 20 + r.yi * r.yi / 80, 1e-12);
    near(vm.runInContext('calculateSMD(10, 4, 20, 12, 4, 20)', c).yi, -r.yi, 1e-15);
    // unequal groups: the pooled SD weights by n - 1
    const u = vm.runInContext('calculateSMD(12, 3, 10, 10, 5, 40)', c), sp = Math.sqrt((9 * 9 + 39 * 25) / 48);
    near(u.yi, (1 - 3 / (4 * 48 - 1)) * 2 / sp, 1e-12);
  });
}

test('row 161: HTA network engine calculateSMD uses the exact factor times d', () => {
  const src = rd('HTA/src/engine/nma.js');
  const s = src.indexOf('calculateSMD(m1, s1, n1, m2, s2, n2) {'); assert.ok(s > 0);
  let j = src.indexOf('{', s), d = 0;
  for (;; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (!d) break; } }
  const c = vm.createContext({ Math });
  vm.runInContext(rd('shared/upper-tail.js'), c);
  vm.runInContext('function ' + src.slice(s, j + 1), c);
  const r = vm.runInContext('calculateSMD(10, 4, 20, 12, 4, 20)', c);      // the engine's contrast is group 2 minus group 1
  near(r.d, 0.5 * exactJ(38), 1e-9);
  near(r.variance, 1 / 20 + 1 / 20 + r.d * r.d / 80, 1e-12);
  near(vm.runInContext('calculateSMD(12, 4, 20, 10, 4, 20)', c).d, -r.d, 1e-15);
});

// ---- the converter's CSV import (means, SDs, n) ----
test('row 226, 228, 95 (analogue): CSV import works with or without a text study column, refuses a blank cell by name, and says when rows are left unread', () => {
  const p = page();
  const sp = Math.sqrt((29 * 8.2 * 8.2 + 29 * 7.9 * 7.9) / 58), g = exactJ(58) * (52.5 - 47.1) / sp;
  for (const extra of [{}, { study: 'Smith 2020', id: 'A-1' }]) {
    p.window.__almLoadCSV([{ ...extra, m1: '52.5', sd1: '8.2', n1: '30', m2: '47.1', sd2: '7.9', n2: '30' }]);
    const rows = Array.from(p.window.__almResultRows);
    near(p.row(rows, "SMD (Hedges' g)").point, g, 1e-10);
    near(p.row(rows, "SMD (Hedges' g)").se, Math.sqrt(1 / 30 + 1 / 30 + g * g / 120), 1e-10);
    near(p.row(rows, 'MD').point, 5.4, 1e-10);
  }
  p.window.__almLoadCSV([{ m1: '52.5', sd1: '', n1: '30', m2: '47.1', sd2: '7.9', n2: '30' }]);
  assert.equal(p.window.__almResultRows.length, 0); assert.match(p.warn(), /column sd1 is blank or not a number/);
  p.window.__almLoadCSV([{ m1: '52.5', sd1: '8.2', n1: '30', m2: '47.1', sd2: '7.9', n2: '30' }, { m1: '1', sd1: '1', n1: '9', m2: '0', sd2: '1', n2: '9' }]);
  assert.match(p.warn(), /only the first of 2 rows/);
});
