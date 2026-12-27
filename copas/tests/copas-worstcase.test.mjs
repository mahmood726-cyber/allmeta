// Worst-case publication bias (copas/copas-worstcase.js). The first bound is checked against the page's port of
// metasens 1.5-3 orbbound(); validation/copas-worstcase/ checks it against metasens itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../shared/ma-core.js');
globalThis.AlmCopasCore = require('../../shared/copas-core.js');
globalThis.AlmCopasOrbbound = require('../copas-orbbound.js');
const W = globalThis.AlmCopasWorstCase = require('../copas-worstcase.js');
const UI = require('../copas-worstcase-ui.js');
const y = [0.25, 0.18, 0.40, 0.30, 0.12, 0.55, 0.22, 0.32, 0.45, 0.28];
const s = [0.08, 0.10, 0.15, 0.09, 0.07, 0.20, 0.08, 0.12, 0.17, 0.10];
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

test('the first bound is the Copas-Jackson bound of the orbbound panel', () => {
  for (const M of [1, 5, 40]) {
    const o = globalThis.AlmCopasOrbbound.fit(y, s, { method_tau: 'REML', level_ma: 0.95, settings: { k_suspect: [M], left: false } });
    near(W.bounds(y, s, o.tau2_metagen, M).cj, o.maxbias[1], 1e-12);
  }
});
test('half of a normal distribution keeps 1 - 2/pi of its variance and shifts by sqrt(2/pi)', () => {
  near(W.varianceKept(0.5), 1 - 2 / Math.PI, 1e-14);
  near(W.meanShift(0.5), Math.sqrt(2 / Math.PI), 1e-14);
});
test('the allocation satisfies its constraint, is optimal, and is never below Copas-Jackson', () => {
  const p = 0.4, a = s.map((x) => 1 / x), best = W.allocate(a, p);
  near(best.prob.reduce((t, q) => t + 1 / q, 0) / a.length, 1 / p, 1e-9);
  const value = (u) => u.reduce((t, x, i) => t + a[i] * W.meanShift(1 / x), 0);
  assert.ok(best.value >= a.reduce((t, x) => t + x, 0) * W.meanShift(p) - 1e-12);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let r = 0; r < 500; r++) {
    const e = a.map(() => rnd() ** (r % 5)), t = e.reduce((x, z) => x + z, 0);
    assert.ok(value(e.map((x) => 1 + x / t * (a.length / p - a.length))) <= best.value + 1e-9);
  }
  // Moving a little between any two studies from the optimum does not raise the value.
  const u = best.prob.map((q) => 1 / q);
  for (let i = 0; i < a.length; i++) for (let j = 0; j < a.length; j++) if (i !== j) {
    const v = u.slice(); v[i] += 1e-3; v[j] -= 1e-3;
    if (v[j] >= 1) assert.ok(value(v) <= best.value + 1e-10);
  }
});
test('equal standard errors: any-selection equals Copas-Jackson; zero unpublished gives zero', () => {
  const b = W.bounds([1, 2, 4], [0.5, 0.5, 0.5], 0.3, 3);
  near(b.anySelect, b.cj, 1e-9);
  assert.ok(b.corrected > b.anySelect);
  const z = W.bounds(y, s, 0.001, 0);
  assert.deepEqual([z.cj, z.anySelect, z.corrected], [0, 0, 0]);
});
test('the corrected tau^2 recovers the truth from a truncated normal sample', () => {
  const n = 2000, yy = Array.from({ length: n }, (_, i) => W.qnorm(0.5 + (i + 0.5) / (2 * n)));
  near(W.tau2Selected(yy, yy.map(() => 1e-6), 0.5), 1, 0.01);
});
test('the tipping number is the first M at which the interval reaches zero', () => {
  const r = UI.analyse(y, s, 'REML', 0.95, [1]);
  for (const k of ['cj', 'anySelect', 'corrected']) {
    const M = r.tip[k], gap = (m) => Math.abs(r.est) - r.crit * r.se - W.bounds(y, s, r.tau2, m)[k];
    assert.ok(M > 0 && gap(M) <= 0 && gap(M - 1) > 0, k);
  }
  assert.ok(r.tip.corrected <= r.tip.anySelect && r.tip.anySelect <= r.tip.cj);
});
test('bad input is refused', () => {
  for (const t of ['1,,2', '-1', '1.5', 'x', '1,']) assert.ok(UI.parseMissing(t, 10).error, t);
  assert.deepEqual(UI.parseMissing('5 1', 10).values, [1, 5]);
  assert.throws(() => W.bounds([1, 2], [0.1, 0], 0, 1));
  assert.throws(() => W.bounds([1, 2], [0.1, 0.1], 0, 500));
  assert.ok(UI.analyse([1, 2], [0.1, 0.1], 'REML', 0.95, [1]).refused);
});
