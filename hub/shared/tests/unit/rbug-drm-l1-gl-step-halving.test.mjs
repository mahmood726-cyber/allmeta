// dosresmeta register I054 (grl: the Newton step is not limited, so counts go negative and the loop dies on
// log()) and I091 (the loop has no usable stop). shared/dose-response.js ported grl verbatim: a study whose
// Greenland-Longnecker equations have a solution was refused, and a loop that never settled returned its
// 1000th iterate without a word. Right answers here are exact: closed form for incidence-rate data, and
// counts the log odds ratios were computed from for case-control data. dosresmeta is not the reference.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../../../../shared/dose-response.js', import.meta.url), 'utf8');
const context = vm.createContext({});
const anchor = '_internal: { nmmin:';
assert.ok(source.includes(anchor));
vm.runInContext(source.replace(anchor, '_internal: { grlCounts: grlCounts, nmmin:'), context);
const DR = context.AlmDoseResponse;
const levels = (cases, n, y, v) => cases.map((a, k) => ({ dose: k, cases: a, n: n[k], y: y[k], v: k ? v : 0 }));
const rowsOf = (L, type) => L.map((l) => ({ dose: l.dose, cases: l.cases, n: l.n, logrr: l.y, se: l.v ? Math.sqrt(l.v) : null, type }));

test('I054 incidence rate: cases 3/50/60, person-time 100 each, log RR 0/-4/-5 is reconstructed (closed form)', () => {
  // GL for rates: A_k is proportional to N_k exp(y_k) and the cases sum to 113.
  const L = levels([3, 50, 60], [100, 100, 100], [0, -4, -5], 0.1);
  const w = L.map((l) => l.n * Math.exp(l.y)), sw = w.reduce((a, b) => a + b), exact = w.map((x) => 113 * x / sw);
  const got = DR._internal.grlCounts(L, 'ir').map((p) => p.A);
  // dosresmeta's stopping rule (squared step < 1e-5, reference cell one step behind) leaves about 1e-5 cases
  got.forEach((a, k) => assert.ok(Math.abs(a - exact[k]) < 1e-4, `row ${k + 1}: ${a} v exact ${exact[k]}`));
  const r = DR.fitDR([{ id: 'A', rows: rowsOf(L, 'ir') }], {});
  assert.equal(r.ok, true, r.error);
  // exact GLS slope and SE from the closed-form counts: -2.7960151983718244, 0.1420375774038166
  assert.ok(Math.abs(r.coef[0] - -2.7960151983718244) < 1e-8);
  assert.ok(Math.abs(Math.sqrt(r.vcov[0][0]) - 0.1420375774038166) < 1e-8);
});

test('I054 case-control and cumulative incidence: counts the log odds ratios came from are recovered', () => {
  // y is the log odds ratio of `truth`; the crude cases have the same total but a different split, so the
  // first full Newton step leaves the range. n = cases + controls.
  const n = [200, 300, 250, 150];
  for (const [type, truth, crude] of [['cc', [58, 10, 43, 47], [15, 79, 23, 41]], ['cc', [25, 157, 10, 72], [26, 132, 39, 67]],
    ['ci', [44, 92, 115, 8], [25, 129, 38, 67]]]) { // "ci" uses the odds equation in this engine (register I002, fixed elsewhere)
    const y = truth.map((a, k) => Math.log((a / (n[k] - a)) / (truth[0] / (n[0] - truth[0]))));
    const got = DR._internal.grlCounts(levels(crude, n, y, 0.09), type).map((p) => p.A);
    got.forEach((a, k) => assert.ok(Math.abs(a - truth[k]) < 1e-3, `${type} row ${k + 1}: ${a} v ${truth[k]}`));
  }
});

test('I054 the result does not depend on the order of the rows', () => {
  const L = levels([3, 50, 60], [100, 100, 100], [0, -4, -5], 0.1), a = DR.fitDR([{ id: 'A', rows: rowsOf(L, 'ir') }], {}),
    b = DR.fitDR([{ id: 'A', rows: rowsOf(L, 'ir').reverse() }], {});
  assert.equal(b.ok, true, b.error);
  assert.ok(Math.abs(a.coef[0] - b.coef[0]) < 1e-12 && Math.abs(a.vcov[0][0] - b.vcov[0][0]) < 1e-12);
});

test('I091 a reconstruction that never settles is refused by name, not used', () => {
  // dosresmeta::grl loops for ever on this study (20 s limit reached in R 4.5.1). The engine used to
  // return its 1000th iterate: cases 43.8/124.5/209.1, which sum to 377 where the study has 335.
  const rows = rowsOf(levels([45, 130, 160], [92, 366, 418], [0, 1.2876, 1.9431], 0.1), 'cc');
  const r = DR.fitDR([{ id: 'Osc', rows }], {});
  assert.equal(r.ok, false);
  assert.match(r.error, /study Osc: covariance reconstruction failed at row \d \(the Greenland–Longnecker steps did not converge/);
});

test('fits dosresmeta completes are unchanged (page example, alcohol and cardiovascular disease)', () => {
  const html = readFileSync(new URL('../../../../dose-response-ma/index.html', import.meta.url), 'utf8');
  const lines = [...html.match(/var EXAMPLE = \[([\s\S]*?)\]\.join/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).filter((l) => l[0] !== '#');
  const by = new Map();
  for (const l of lines) { const p = l.split(',').map((c) => c.trim()); if (!by.has(p[0])) by.set(p[0], []);
    by.get(p[0]).push({ dose: +p[1], cases: +p[2], n: +p[3], logrr: +p[4], se: p[5] === '' ? null : +p[5], type: p[6] }); }
  const st = [...by].map(([id, rows]) => ({ id, rows }));
  // values of origin/main at 0426cb1, before this change
  assert.equal(DR.fitDR(st, {}).coef[0], -0.004365416608587985);
  assert.equal(DR.fitDR(st, { proc: '1stage', method: 'fixed' }).coef[0], -0.0043738198820354075);
  const q = DR.fitDR(st, { model: 'quadratic', method: 'fixed' });
  assert.equal(q.coef[0], -0.015496282642399292); assert.equal(q.coef[1], 0.00020900316089476155);
});
