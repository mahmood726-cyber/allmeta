// Pins for the E-value engine used by effect-size-converter and evalue/, and for the converter's CSV import,
// against fault classes of a register of faults reported in the R package effectsize: impossible inputs
// converted to a number (C086, C124, C126), an interval that excludes its estimate (C031, C040), a direction
// that flips the answer (C001, C005), and input that is dropped without a word (C007, C025).
// Reference: the closed form E = RR + sqrt(RR (RR - 1)) of VanderWeele and Ding (2017) and its symmetry
// under RR -> 1/RR. The pages do not show these specific faults on these inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import EV from '../../../../shared/evalue.js';
import { page, refused } from './_rbug-es-conv-page.mjs';

const e = rr => rr + Math.sqrt(rr * (rr - 1));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

test('direction: a protective estimate and its reciprocal give the same E-values', () => {
  for (const [pt, lo, hi] of [[2, 1.5, 2.7], [9, 1.386, 58.44], [1.05, 1.01, 1.09], [400, 50, 3200]]) {
    const a = EV.eValues('RR', pt, lo, hi), b = EV.eValues('RR', 1 / pt, 1 / hi, 1 / lo);
    assert.ok(rel(a.point, e(pt)) < 1e-14 && rel(a.ci, e(lo)) < 1e-14);
    assert.ok(rel(b.point, a.point) < 1e-12 && rel(b.ci, a.ci) < 1e-12, `RR ${pt}`);
  }
  const a = EV.eValues('SMD', 0.5, 0.1, 0.9), b = EV.eValues('SMD', -0.5, -0.9, -0.1);
  assert.ok(rel(a.point, b.point) < 1e-12 && rel(a.ci, b.ci) < 1e-12);
  assert.ok(rel(a.point, e(Math.exp(0.91 * 0.5))) < 1e-14);
});

test('an interval that reaches the null gives 1, never a value from the far limit', () => {
  assert.equal(EV.eValues('RR', 2, 0.9, 4).ci, 1);
  assert.equal(EV.eValues('RR', 0.5, 0.2, 1.1).ci, 1);
  assert.equal(EV.eValues('SMD', 0.5, -0.1, 0.9).ci, 1);
  assert.equal(EV.eValues('RR', 1, 0.5, 2).point, 1);
});

test('impossible input is refused: reversed limits, an estimate outside its limits, non-positive ratios', () => {
  assert.match(refused(() => EV.eValues('RR', 2, 2.7, 1.5)), /lower bound must not exceed upper/);
  assert.match(refused(() => EV.eValues('RR', 2, 2.5, 3)), /must contain the point estimate/);
  assert.match(refused(() => EV.eValues('RR', 2, null, 1.5)), /must contain the point estimate/);
  assert.match(refused(() => EV.eValues('OR', 2, -1, 3)), /must be positive/);
  assert.match(refused(() => EV.eValues('HR', -2, 1, 3)), /must be positive/);
  assert.ok(Number.isNaN(EV.eValues('RR', -2, null, null).point), 'a negative ratio without limits has no E-value');
  assert.ok(Number.isNaN(EV.eValues('RR', 0, null, null).point));
});

test('the rare-outcome option changes OR and HR and nothing else (pinned: it has no effect for RR and SMD)', () => {
  assert.ok(rel(EV.eValues('OR', 2, 1.5, 2.7).point, e(Math.SQRT2)) < 1e-14);
  assert.ok(rel(EV.eValues('OR', 2, 1.5, 2.7, { rare: true }).point, e(2)) < 1e-14);
  assert.notEqual(EV.eValues('HR', 1.6, 1.2, 2.1).point, EV.eValues('HR', 1.6, 1.2, 2.1, { rare: true }).point);
  assert.equal(EV.eValues('RR', 2, 1.5, 2.7).point, EV.eValues('RR', 2, 1.5, 2.7, { rare: true }).point);
  assert.equal(EV.eValues('SMD', 0.5, 0.1, 0.9).point, EV.eValues('SMD', 0.5, 0.1, 0.9, { rare: true }).point);
});

test('risk-difference E-value: negative counts, an empty group and a negative risk difference are refused', () => {
  assert.match(refused(() => EV.eValuesRD(-1, 5, 2, 5)), /Negative cell counts/);
  assert.match(refused(() => EV.eValuesRD(0, 0, 2, 5)), /at least one participant/);
  assert.match(refused(() => EV.eValuesRD(1, 9, 9, 1)), /RD < 0/);
  const r = EV.eValuesRD(9, 1, 1, 9);
  assert.ok(rel(r.rd, 0.8) < 1e-15 && rel(r.biasFactor, 9) < 1e-12 && rel(r.point, e(9)) < 1e-12);
});

test('CSV import: a blank or non-numeric cell is refused, only the first row is used and the page says so', () => {
  const p = page();
  const good = { m1: '52.5', sd1: '8.2', n1: '30', m2: '47.1', sd2: '7.9', n2: '30' };
  p.window.__almLoadCSV([good, good, good]);
  assert.match(p.warn(), /imported only the first of 3 rows/);
  const g = p.window.__almResultRows.find(r => r.scale === "SMD (Hedges' g)");
  const sp = Math.sqrt((29 * 8.2 ** 2 + 29 * 7.9 ** 2) / 58), J = 1 - 3 / (4 * 58 - 1);   // J approximation is good to 1e-4 here
  assert.ok(Math.abs(g.point - J * (52.5 - 47.1) / sp) < 1e-4);
  for (const bad of [{ ...good, sd1: '' }, { ...good, n2: 'abc' }, { ...good, m1: null }, { ...good, n1: '1' }, { ...good, sd2: '0' }, { ...good, sd2: '-1' }, { ...good, n1: '2.5' }]) {
    p.window.__almLoadCSV([bad]);
    assert.match(p.warn(), /CSV rejected/, JSON.stringify(bad));
    assert.equal(p.window.__almResultRows.length, 0, 'no rows are left on screen after a refusal');
  }
});
