'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const B = require('../../../validation/binary-asymmetry/binary-null.js');
// BCG vaccine trials (metafor::dat.bcg): events and totals. Reference values: metafor 5.2-1.
const a = [4, 6, 3, 62, 33, 180, 8, 505, 29, 17, 186, 5, 27], n1 = [123, 306, 231, 13598, 5069, 1541, 2545, 88391, 7499, 1716, 50634, 2498, 16913];
const c = [11, 29, 11, 248, 47, 372, 10, 499, 45, 65, 141, 3, 29], n2 = [139, 303, 220, 12867, 5808, 1451, 629, 88391, 7277, 1665, 27338, 2341, 17854];
const BCG = a.map((x, i) => ({ a: x, n1: n1[i], c: c[i], n2: n2[i] }));
const near = (x, y, tol) => assert.ok(Math.abs(x - y) < tol, x + ' vs ' + y);

test('Egger t, DerSimonian-Laird tau^2 and Mantel-Haenszel log OR equal metafor', () => {
  const N = B.nullModel(BCG);
  near(N.t, -1.506950696694, 1e-9); near(N.tau2, 0.366343406726, 1e-9); near(N.mu, -0.473410988389, 1e-9);
});
test('an empty cell gets 0.5 in all four cells; a study without information is left out', () => {
  const e = B.effect(0, 10, 3, 10);
  near(e[0], Math.log(0.5 * 7.5 / (10.5 * 3.5)), 1e-12); near(e[1], Math.sqrt(1 / 0.5 + 1 / 10.5 + 1 / 3.5 + 1 / 7.5), 1e-12);
  assert.equal(B.effect(0, 10, 0, 12), null); assert.equal(B.effect(10, 10, 12, 12), null);
});
test('binomial draws have the right frequencies', () => {
  const u = B.rng(5), n = 40000, f = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) f[B.rbinom(5, 0.3, u)]++;
  [0.16807, 0.36015, 0.3087, 0.1323, 0.02835, 0.00243].forEach((p, i) => near(f[i] / n, p, 4 * Math.sqrt(p * (1 - p) / n)));
});
test('the simulated reference is off centre and moves the p-value', () => {
  const r = B.test(BCG, { draws: 999, seed: 1 });
  assert.equal(r.draws, 999); assert.ok(r.nullMean < -0.2, 'null mean ' + r.nullMean);
  assert.ok(r.p > 0.2, 'usual p is 0.160, simulated p ' + r.p);
  assert.deepEqual(B.test(BCG, { draws: 999, seed: 1 }), r);
});
test('impossible counts and too few studies are refused', () => {
  assert.throws(() => B.test([{ a: 5, n1: 4, c: 1, n2: 9 }]), /Row 1/);
  assert.throws(() => B.test([{ a: 1.5, n1: 4, c: 1, n2: 9 }]), /Row 1/);
  assert.throws(() => B.test(BCG.slice(0, 4)), /At least 5/);
});
