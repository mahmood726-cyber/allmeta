// Pins for the effect-size-converter "Convert between scales" table against the baseline-risk and
// impossible-input fault classes of a register of faults reported in the R package effectsize
// (rows C012, C086, C087, C088, C089, C124, C125, C126: a baseline risk that is accepted but not used,
// impossible risks and ratios converted to a number, probabilities above 1).
// Reference: exact algebra (round trips; OR = odds(p1)/odds(p0), RR = p1/p0, RD = p1 - p0) and a
// central-difference delta method for the SEs. The page does not show these specific faults on these inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { page } from './_rbug-es-conv-page.mjs';

const p = page();
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const P0 = [0.001, 0.05, 0.2, 0.5, 0.8, 0.999];
const OR = [0.01, 0.1111, 0.5, 1, 2, 7.5, 400];

test('C012: the baseline risk changes OR -> RR, and RR -> OR with the same risk returns the odds ratio', () => {
  let worst = 0, n = 0;
  for (const p0 of P0) for (const or of OR) {
    const a = p.convert({ 'in-type': 'OR', 'in-est': or, 'in-se': 0.3, 'ctx-p0': p0 });
    const rr = p.row(a, 'RR'), rdRow = p.row(a, 'RD');
    const p1 = or * p0 / (1 - p0 + or * p0);
    worst = Math.max(worst, rel(rr.point, p1 / p0));
    assert.ok(Math.abs(rdRow.point - (p1 - p0)) < 1e-15, `RD at OR ${or}, p0 ${p0}`);
    assert.ok(rr.point * p0 > 0 && rr.point * p0 < 1, 'implied risk stays inside (0, 1)');
    if (Math.abs(1 - p0 * rr.point) < 0.001) continue;   // the page reports the OR without an SE at the risk ceiling
    const b = p.convert({ 'in-type': 'RR', 'in-est': rr.point, 'in-se': rr.se, 'ctx-p0': p0 });
    const back = p.row(b, 'OR');
    worst = Math.max(worst, rel(back.point, or), rel(back.se, 0.3));
    n++;
  }
  assert.ok(n >= 35, `round trips: ${n}`);
  assert.ok(worst < 1e-9, `largest relative round-trip difference ${worst}`);
});

test('C012: a different baseline risk gives a different risk ratio (the field is not ignored)', () => {
  const rr = p0 => p.row(p.convert({ 'in-type': 'OR', 'in-est': 2, 'in-se': 0.2, 'ctx-p0': p0 }), 'RR').point;
  assert.ok(Math.abs(rr(0.2) - 2 / 1.2) < 1e-15);
  assert.ok(Math.abs(rr(0.6) - 2 / 1.6) < 1e-15);
  assert.equal(p.row(p.convert({ 'in-type': 'OR', 'in-est': 2, 'in-se': 0.2 }), 'RR'), undefined, 'no RR row without a baseline risk');
});

test('C012: SE of ln(RR) from ln(OR) equals the numerical delta method', () => {
  let worst = 0;
  for (const p0 of P0) for (const or of OR) {
    const f = l => { const o = Math.exp(l); return Math.log(o / (1 - p0 + p0 * o)); };
    const h = 1e-5, l = Math.log(or), deriv = (f(l + h) - f(l - h)) / (2 * h);
    const rr = p.row(p.convert({ 'in-type': 'OR', 'in-est': or, 'in-se': 0.3, 'ctx-p0': p0 }), 'RR');
    worst = Math.max(worst, Math.abs(rr.se - Math.abs(deriv) * 0.3));
  }
  assert.ok(worst < 1e-9, `largest SE difference ${worst}`);
});

test('C012: OR -> SMD (logit) -> OR returns the odds ratio, with or without a baseline risk', () => {
  for (const or of OR) for (const p0 of ['', 0.2]) {
    const s = p.row(p.convert({ 'in-type': 'OR', 'in-est': or, 'in-se': 0.3, 'ctx-p0': p0 }), 'SMD (logit method)');
    assert.ok(Math.abs(s.point - Math.log(or) * Math.sqrt(3) / Math.PI) < 1e-12);
    const back = p.row(p.convert({ 'in-type': 'SMD', 'in-est': s.point, 'in-se': s.se, 'ctx-p0': p0 }), 'OR (logit approximation)');
    assert.ok(rel(back.point, or) < 1e-12 && rel(back.se, 0.3) < 1e-12, `OR ${or}`);
  }
});

test('C086, C087, C124: impossible baseline risks and ratios are refused with a reason, no row is shown', () => {
  const cases = [
    [{ 'in-type': 'OR', 'in-est': 2, 'in-se': 0.2, 'ctx-p0': 1.5 }, /Baseline risk must be strictly between 0 and 1/],
    [{ 'in-type': 'OR', 'in-est': 2, 'in-se': 0.2, 'ctx-p0': 1.4 }, /Baseline risk/],
    [{ 'in-type': 'OR', 'in-est': 2, 'in-se': 0.2, 'ctx-p0': 1 }, /Baseline risk/],
    [{ 'in-type': 'OR', 'in-est': 2, 'in-se': 0.2, 'ctx-p0': 0 }, /Baseline risk/],
    [{ 'in-type': 'RR', 'in-est': 2, 'in-se': 0.2, 'ctx-p0': -0.1 }, /Baseline risk/],
    [{ 'in-type': 'OR', 'in-est': -2, 'in-se': 0.2, 'ctx-p0': 0.5 }, /must be greater than 0/],
    [{ 'in-type': 'OR', 'in-est': 0, 'in-se': 0.2, 'ctx-p0': 0.5 }, /must be greater than 0/],
    [{ 'in-type': 'RR', 'in-est': -2, 'in-se': 0.2, 'ctx-p0': 0.3 }, /must be greater than 0/],
    [{ 'in-type': 'HR', 'in-est': -1, 'in-se': 0.2 }, /must be greater than 0/],
    [{ 'in-type': 'RD', 'in-est': 1.3, 'in-se': 0.1 }, /between -1 and \+1/],
    [{ 'in-type': 'RD', 'in-est': -1.01, 'in-se': 0.1 }, /between -1 and \+1/],
    [{ 'in-type': 'OR', 'in-est': 2, 'in-se': 0 }, /strictly positive standard error/],
    [{ 'in-type': 'OR', 'in-est': 2, 'in-se': -0.2 }, /strictly positive standard error/],
  ];
  for (const [v, re] of cases) {
    const rows = p.convert(v);
    assert.equal(rows.length, 0, JSON.stringify(v));
    assert.match(p.warn(), re, JSON.stringify(v));
  }
});

test('C088: RR x p0 >= 1 and p0 + RD outside (0, 1) give no implied OR, RR or risk above 1, and say why', () => {
  const a = p.convert({ 'in-type': 'RR', 'in-est': 2.6, 'in-se': 0.2, 'ctx-p0': 0.5 });
  assert.deepEqual(a.map(r => r.scale), ['RR', 'ln(RR)', 'OR']);
  assert.ok(Number.isNaN(p.row(a, 'OR').point));
  assert.match(p.row(a, 'OR').note, /1\.300 outside \(0,1\)/);
  const b = p.convert({ 'in-type': 'RD', 'in-est': 0.8, 'in-se': 0.1, 'ctx-p0': 0.5 });
  assert.deepEqual(b.map(r => r.scale), ['RD']);
  assert.match(p.warn(), /1\.300 is outside \(0,1\), so the implied RR and OR are not shown/);
  const c = p.convert({ 'in-type': 'RD', 'in-est': -0.8, 'in-se': 0.1, 'ctx-p0': 0.5 });
  assert.deepEqual(c.map(r => r.scale), ['RD']);
  assert.match(p.warn(), /-0\.300 is outside \(0,1\)/);
  // inside the range the implied values are the exact ones
  const d = p.convert({ 'in-type': 'RD', 'in-est': 0.3, 'in-se': 0.1, 'ctx-p0': 0.2 });
  assert.ok(Math.abs(p.row(d, 'RR (implied)').point - 2.5) < 1e-15 && Math.abs(p.row(d, 'OR (implied)').point - 4) < 1e-12);
});

test('direction: the reciprocal ratio mirrors every converted row', () => {
  for (const p0 of ['', 0.3]) {
    const a = p.convert({ 'in-type': 'OR', 'in-est': 4, 'in-se': 0.25, 'ctx-p0': p0 });
    const b = p.convert({ 'in-type': 'OR', 'in-est': 0.25, 'in-se': 0.25, 'ctx-p0': p0 });
    assert.ok(Math.abs(p.row(a, 'ln(OR)').point + p.row(b, 'ln(OR)').point) < 1e-15);
    assert.ok(Math.abs(p.row(a, 'SMD (logit method)').point + p.row(b, 'SMD (logit method)').point) < 1e-15);
    assert.ok(rel(p.row(a, 'OR').lo, 1 / p.row(b, 'OR').hi) < 1e-14);
  }
});

test('C099: the table prints no magnitude label (small, medium, large) for any type', () => {
  for (const type of ['OR', 'RR', 'RD', 'SMD', 'MD', 'HR', 'IRR']) {
    const rows = p.convert({ 'in-type': type, 'in-est': 0.5, 'in-se': 0.1, 'ctx-p0': 0.2, 'ctx-sd': 2 });
    assert.ok(rows.length > 0);
    for (const r of rows) assert.doesNotMatch(r.scale + ' ' + r.note, /\b(small|medium|large|negligible|trivial)\b(?! df|-sample|-df)/i);
  }
});
