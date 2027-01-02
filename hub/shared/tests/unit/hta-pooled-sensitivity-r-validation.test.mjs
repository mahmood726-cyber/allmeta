// PooledSensitivity against an independent base-R reference (hta-pooled-sensitivity-r-validation.R, written from the description alone):
// one-way grids and outcomes, swing, tornado order, thresholds (scan + uniroot in R, scan + bisection here), two-way grids and decisions.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHTA, CORE, relDiff } from './_hta_load.mjs';

const { PooledSensitivity: X } = loadHTA([...CORE, 'engine/pooledModel.js', 'engine/pooledSensitivity.js'], ['PooledSensitivity']);
const here = path.dirname(fileURLToPath(import.meta.url)), fx = JSON.parse(fs.readFileSync(path.join(here, 'hta-pooled-sensitivity-r-validation.json'), 'utf8'));
const A = (x) => [].concat(x), near = (got, want, tol, msg) => assert.ok(relDiff(got, want) <= tol || Math.abs(got - want) <= 1e-8, `${msg}: ${got} vs R ${want}`);
const specOf = (c) => Object.assign({}, c.spec, { effect: Object.assign({ se: 0.1 }, c.spec.effect), uncertainty: {} });
const rows = (m) => (Array.isArray(m[0]) ? m : A(m)).map(A);

test('R reference file has the agreed coverage', () => {
  assert.ok(fx.cases.length >= 12); const has = (f) => fx.cases.some(f);
  ['HR', 'RR', 'OR'].forEach(m => assert.ok(has(c => c.spec.effect.measure === m), m)); ['life-table', 'beginning', 'end'].forEach(k => assert.ok(has(c => c.spec.settings.counting === k), k)); [1, 5, 20].forEach(h => assert.ok(has(c => c.spec.settings.horizon === h), 'H' + h));
  [0, 20000, 30000, 100000].forEach(w => assert.ok(has(c => c.wtp === w), 'wtp' + w)); [3, 7, 11, 21].forEach(n => assert.ok(has(c => c.n === n), 'n' + n));
  const keys = new Set(fx.cases.flatMap(c => c.ranges.map(r => r.key))); ['ratio', 'pEvent', 'dBg', 'dProg', 'drugInt', 'drugComp', 'cWell', 'cProg', 'uWell', 'uProg'].forEach(k => assert.ok(keys.has(k), k));
  assert.ok(fx.cases.filter(c => c.expected.params.some(p => A(p.thresholds).length > 0)).length >= 6, 'cases with a threshold'); assert.ok(has(c => c.expected.params.some(p => A(p.thresholds).length === 2)), 'a case with two thresholds'); assert.ok(has(c => c.expected.params.every(p => A(p.thresholds).length === 0)), 'a case with none');
  assert.ok(fx.cases.some(c => c.twsa.length) && fx.cases.flatMap(c => c.twsa).some(t => t.n === 25 || t.m === 25) && fx.cases.flatMap(c => c.twsa).some(t => t.n === 9 && t.m === 9));
});

test('one-way: grid, net benefit of each arm, difference, swing, tornado order and thresholds equal R, in every case', () => {
  let cells = 0, thr = 0;
  fx.cases.forEach((c) => {
    const r = X.owsa(specOf(c), c.ranges, c.wtp, c.n); assert.equal(r.errors.length, 0, c.name + ' ' + r.errors.join('|')); assert.equal(r.capped, 0, c.name + ' no capped cell');
    near(r.base.delta, c.expected.baseDelta, 1e-11, c.name + ' base delta'); assert.equal(r.tornado.join(), A(c.expected.tornado).join(), c.name + ' tornado order');
    c.expected.params.forEach((e, i) => { const p = r.params[i], w = c.name + ' ' + e.key; assert.equal(p.key, e.key);
      A(e.values).forEach((v, k) => { cells++; near(p.values[k], v, 1e-14, w + ' value ' + k); near(p.nmbInt[k], A(e.nmbInt)[k], 1e-11, w + ' nmbInt ' + k); near(p.nmbComp[k], A(e.nmbComp)[k], 1e-11, w + ' nmbComp ' + k); near(p.delta[k], A(e.delta)[k], 1e-10, w + ' delta ' + k); });
      near(p.swing, e.swing, 1e-10, w + ' swing'); const t = A(e.thresholds); assert.equal(p.thresholds.length, t.length, w + ' number of thresholds: ' + JSON.stringify(p.thresholds.map(x => x.value)) + ' vs R ' + JSON.stringify(t));
      t.forEach((v, k) => { thr++; assert.ok(Math.abs(p.thresholds[k].value - v) <= 1e-9 * (p.hi - p.lo), w + ' threshold ' + p.thresholds[k].value + ' vs R ' + v); assert.notEqual(p.thresholds[k].from, p.thresholds[k].to); }); });
  });
  assert.ok(cells >= 450 && thr >= 12, `cells ${cells}, thresholds ${thr}`);
});

test('two-way: the grid of differences, the decision map and the share of adopt cells equal R', () => {
  let cells = 0, mixed = 0;
  fx.cases.forEach((c) => c.twsa.forEach((t) => {
    const r = X.twsa(specOf(c), t.a, t.b, c.wtp, t.n, t.m), w = c.name + ' ' + t.a.key + 'x' + t.b.key; assert.equal(r.errors.length, 0, w + ' ' + r.errors.join('|'));
    const d = rows(t.expected.delta), dec = rows(t.expected.decision); assert.equal(r.delta.length, t.n); assert.equal(r.delta[0].length, t.m);
    d.forEach((row, i) => row.forEach((v, j) => { cells++; near(r.delta[i][j], v, 1e-10, `${w} [${i},${j}]`); assert.equal(r.decision[i][j], dec[i][j], `${w} decision [${i},${j}]`); }));
    near(r.shareAdopt, t.expected.shareAdopt, 1e-14, w + ' share'); if (r.shareAdopt > 0 && r.shareAdopt < 1) mixed++;
  }));
  assert.ok(cells >= 240, "cells " + cells); assert.ok(mixed >= 2, 'grids with both decisions: ' + mixed);
});

test('negative control: a tampered R number, a reordered tornado and a shifted threshold are each caught by the same comparisons', () => {
  const c = fx.cases[0], r = X.owsa(specOf(c), c.ranges, c.wtp, c.n), e = c.expected.params.find(p => A(p.thresholds).length > 0), p = r.params.find(q => q.key === e.key);
  assert.throws(() => near(p.delta[3], A(e.delta)[3] * 1.0001 + 1, 1e-10, 'tampered'), /vs R/); const t = A(e.thresholds)[0]; assert.ok(!(Math.abs(p.thresholds[0].value - (t + 1e-6 * (p.hi - p.lo))) <= 1e-9 * (p.hi - p.lo)), 'a shifted threshold fails');
  const swapped = r.tornado.slice(); [swapped[0], swapped[1]] = [swapped[1], swapped[0]]; assert.notEqual(swapped.join(), A(c.expected.tornado).join());
});
