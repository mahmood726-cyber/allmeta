// Pins for the effect-size-converter page against the small-df, extreme-input, CI-level and zero-cell fault
// classes of a register of faults reported in the R package effectsize (rows C024: Hedges' g of 0 at 1 error df;
// C058: failure at a huge t; C064, C104: CI level below 0.5, 0 and 1; C030: zero cell without a correction or a
// warning; C065/C090: negative F; C008/C025: a requested CI level that is not used).
// Reference: exact mathematics (gamma-function J, F = t^2, the normal CDF of es-plus.js for the level).
// The page does not show these specific faults on these inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { page, esPlus, refused } from './_rbug-es-conv-page.mjs';

const p = page(), E = esPlus();
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const means = (n1, n2, extra = {}) => ({ m1i: 1, sd1i: 1, n1i: n1, m2i: 0, sd2i: 1, n2i: n2, ...extra });

test('C024: with 1 error df Hedges g is refused, never reported as 0 with a [0, 0] interval', () => {
  for (const m of ['SMD', 'SMDH']) for (const [n1, n2] of [[2, 1], [1, 2], [1, 1]])
    assert.match(refused(() => E.compute(m, means(n1, n2))), /at least 2 degrees of freedom/, `${m} ${n1},${n2}`);
  for (const m of ['SMD1', 'SMD1H']) assert.match(refused(() => E.compute(m, means(5, 2))), /at least 2 degrees of freedom/, m);
  // the conversion table: group sizes below 2 are refused, so J(1) is never used
  for (const [n1, n2] of [[2, 1], [1, 2], [1, 1], [0, 5]]) {
    assert.equal(p.convert({ 'in-type': 'SMD', 'in-est': 0.5, 'in-se': 0.2, 'der-n1': n1, 'der-n2': n2 }).length, 0);
    assert.match(p.warn(), /whole numbers of at least 2/);
    assert.equal(p.derive({ 'in-type': 'SMD', 'der-t': 100, 'der-n1': n1, 'der-n2': n2 }).length, 0);
    assert.match(p.warn(), /integers >= 2/);
  }
});

test('C024: at 2 error df the correction is the exact J(2) = 1/sqrt(pi) = 0.5641896 and g is not 0', () => {
  const J2 = 1 / Math.sqrt(Math.PI);   // Gamma(1) / (sqrt(1) Gamma(1/2))
  const r = E.compute('SMD', means(2, 2));
  assert.ok(rel(r.yi, J2) < 1e-12 && r.lb < r.yi && r.ub > r.yi && r.sei > 0);
  const rows = p.convert({ 'in-type': 'SMD', 'in-est': 1, 'in-se': 0.4, 'der-n1': 2, 'der-n2': 2 });
  assert.ok(rel(p.row(rows, "SMD (Hedges' g)").point, J2) < 1e-12);
  // J(3) = Gamma(3/2) / (sqrt(3/2) Gamma(1)) = (sqrt(pi)/2) / sqrt(1.5)
  const r3 = E.compute('SMD', means(2, 3));
  const sp = 1, d = 1 / sp;
  assert.ok(rel(r3.yi, d * (Math.sqrt(Math.PI) / 2) / Math.sqrt(1.5)) < 1e-12);
});

test('C058: a huge t at 2 error df gives a finite g, SE and interval; F = t^2 gives the same with its sign', () => {
  for (const t of [61, 100, 1e6, 1e150, -1e6]) {
    const rows = p.derive({ 'in-type': 'SMD', 'der-t': t, 'der-n1': 2, 'der-n2': 2 });
    const g = p.row(rows, "SMD (Hedges' g)");
    assert.ok(Number.isFinite(g.point) && Number.isFinite(g.se) && g.se > 0 && g.lo < g.point && g.hi > g.point, `t = ${t}`);
    assert.ok(rel(g.point, t * (1 / Math.sqrt(Math.PI))) < 1e-12, `g = J(2) t sqrt(1/2 + 1/2) at t = ${t}`);
    assert.ok(rel(g.se * g.se, 1 + g.point * g.point / 8) < 1e-12, 'LS variance 1/n1 + 1/n2 + g^2 / (2 (n1 + n2))');
  }
  const a = p.derive({ 'in-type': 'SMD', 'der-t': -3, 'der-n1': 7, 'der-n2': 12 }).map(r => [r.point, r.se]);
  const b = p.derive({ 'in-type': 'SMD', 'der-f': 9, 'der-f-sign': '-1', 'der-n1': 7, 'der-n2': 12 }).map(r => [r.point, r.se]);
  assert.deepEqual(a, b);
});

test('C090: a negative F, an F without a direction, a non-finite t and t/F for a non-SMD type are refused', () => {
  const cases = [
    [{ 'in-type': 'SMD', 'der-f': -3, 'der-f-sign': '1', 'der-n1': 10, 'der-n2': 10 }, /F must be nonnegative/],
    [{ 'in-type': 'SMD', 'der-f': 4, 'der-f-sign': '', 'der-n1': 10, 'der-n2': 10 }, /no direction/],
    [{ 'in-type': 'SMD', 'der-t': 'Infinity', 'der-n1': 10, 'der-n2': 10 }, /t must be finite/],
    [{ 'in-type': 'OR', 'in-est': 2, 'der-t': 2.1, 'der-n1': 10, 'der-n2': 10 }, /derives SMD only/],
  ];
  for (const [v, re] of cases) { assert.equal(p.derive(v).length, 0, JSON.stringify(v)); assert.match(p.warn(), re); }
});

test('C064, C104, C008: the entered CI level is used at every level, including below 50%; 0, 100 and fractions are refused', () => {
  for (const level of [1, 30, 50, 80, 90, 95, 99, 99.9999]) {
    const rows = p.derive({ 'in-type': 'MD', 'in-est': 1, 'der-lo': 0, 'der-hi': 2, 'der-scale': 'raw', 'der-level': level });
    const se = p.row(rows, 'MD').se;
    // half-width / SE must be the two-sided normal quantile of that level: Phi(z) = (1 + level) / 2
    assert.ok(Math.abs(E.pnorm(1 / se) - (1 + level / 100) / 2) < 1e-12, `level ${level}: SE ${se}`);
  }
  // a lower level means a larger SE for the same limits (a 30% interval is not read as a 70% one)
  const se = l => p.row(p.derive({ 'in-type': 'MD', 'in-est': 1, 'der-lo': 0, 'der-hi': 2, 'der-scale': 'raw', 'der-level': l }), 'MD').se;
  assert.ok(se(30) > se(70) && se(70) > se(95));
  for (const [level, re] of [[0, /between 0 and 100/], [100, /between 0 and 100/], [-5, /between 0 and 100/], ['abc', /between 0 and 100/], [0.95, /as a percentage/], [0.5, /as a percentage/]]) {
    assert.equal(p.derive({ 'in-type': 'MD', 'in-est': 1, 'der-lo': 0, 'der-hi': 2, 'der-scale': 'raw', 'der-level': level }).length, 0, `level ${level}`);
    assert.match(p.warn(), re, `level ${level}`);
    assert.equal(p.el('in-se').value, '', 'no SE is written after a refusal');
  }
  // ratio scale: log limits, same rule
  const or = p.row(p.derive({ 'in-type': 'OR', 'in-est': 2, 'der-lo': 1.2, 'der-hi': 3.3, 'der-scale': 'log', 'der-level': 30 }), 'OR');
  assert.ok(Math.abs(E.pnorm(Math.log(3.3 / 1.2) / (2 * or.se)) - 0.65) < 1e-12);
});

test('C030: a zero cell gets the stated 1/2 correction, finite limits and a note; add = 0 measures say so by refusing or staying finite', () => {
  const t = { ai: 10, bi: 0, ci: 5, di: 10 };
  const or = E.compute('OR', t);
  assert.ok(rel(or.yi, Math.log((10.5 / 0.5) / (5.5 / 10.5))) < 1e-14);
  assert.ok(rel(or.vi, 1 / 10.5 + 1 / 0.5 + 1 / 5.5 + 1 / 10.5) < 1e-14);
  assert.match(or.note, /1\/2 was added to every cell/);
  for (const m of ['OR', 'RR', 'RD', 'PETO', 'YUQ', 'YUY', 'PBIT', 'OR2DN', 'OR2DL']) for (const tab of [t, { ai: 0, bi: 5, ci: 0, di: 5 }, { ai: 3, bi: 0, ci: 0, di: 3 }]) {
    const r = E.compute(m, tab);
    assert.ok([r.yi, r.sei, r.lb, r.ub].every(Number.isFinite) && r.sei > 0, `${m} ${JSON.stringify(tab)}`);
    assert.match(r.note, /zero cell/i, m);
  }
  assert.equal(E.compute('OR', { ai: 9, bi: 1, ci: 1, di: 9 }).note, '', 'no correction and no note without a zero');
  // double-zero table: log OR exactly 0 after the correction, reported with the note, not NaN
  assert.equal(E.compute('OR', { ai: 0, bi: 5, ci: 0, di: 5 }).yi, 0);
  // phi with a perfect table has zero variance: refused, not a [1, 1] interval
  assert.match(refused(() => E.compute('PHI', { ai: 3, bi: 0, ci: 0, di: 3 })), /variance of zero/);
  assert.match(refused(() => E.compute('COR', { ri: 1, ni: 10 })), /zero sampling variance/);
  assert.match(refused(() => E.compute('OR', { ai: 0, bi: 0, ci: 1, di: 2 })), /at least one participant/);
  // one group proportions and rates
  for (const m of ['PR', 'PLN', 'PLO', 'PRZ']) assert.match(E.compute(m, { xi: 0, ni: 10 }).note, /1\/2 was added/);
  assert.match(E.compute('IRLN', { xi: 0, ti: 10 }).note, /1\/2 was added/);
});

test('arm swap: swapping the groups flips the sign of every difference measure and leaves the SE unchanged', () => {
  for (const m of ['OR', 'RR', 'RD', 'PETO', 'AS', 'PHI', 'YUQ', 'YUY', 'PBIT']) for (const [a, b, c, d] of [[10, 0, 5, 10], [9, 1, 1, 9], [4, 6, 7, 3]]) {
    const x = E.compute(m, { ai: a, bi: b, ci: c, di: d }), y = E.compute(m, { ai: c, bi: d, ci: a, di: b });
    assert.ok(Math.abs(x.yi + y.yi) < 1e-12 && rel(x.sei, y.sei) < 1e-12, `${m} ${a},${b},${c},${d}`);
  }
  for (const m of ['SMD', 'SMDH', 'MD']) {
    const x = E.compute(m, { m1i: 5, sd1i: 2, n1i: 6, m2i: 3, sd2i: 1, n2i: 9 }), y = E.compute(m, { m1i: 3, sd1i: 1, n1i: 9, m2i: 5, sd2i: 2, n2i: 6 });
    assert.ok(Math.abs(x.yi + y.yi) < 1e-12 && rel(x.sei, y.sei) < 1e-12, m);
  }
});
