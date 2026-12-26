'use strict';
// B9 overlap-aware pooling: hand-computable cases + independent oracle for the GLS algebra.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const OP = require('../shared/overlap-pooling.js');
const Z = 1.959963984540054;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' got ' + a + ' want ' + b);

// ---- independent oracle: exact rational arithmetic (BigInt fractions) + Gauss-Jordan inverse ----
const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) { [a, b] = [b, a % b]; } return a; };
class Fr {
  constructor(n, d = 1n) { if (d < 0n) { n = -n; d = -d; } const g = gcd(n, d) || 1n; this.n = n / g; this.d = d / g; }
  add(o) { return new Fr(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o) { return new Fr(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o) { return new Fr(this.n * o.n, this.d * o.d); }
  div(o) { return new Fr(this.n * o.d, this.d * o.n); }
  num() { return Number(this.n) / Number(this.d); }
}
const F = (n, d = 1) => new Fr(BigInt(n), BigInt(d));
function invFr(M) { // Gauss-Jordan on fractions
  const n = M.length, A = M.map((r, i) => r.concat(r.map((_, j) => (i === j ? F(1) : F(0)))));
  for (let c = 0; c < n; c++) {
    let p = c; while (A[p][c].n === 0n) p++;
    [A[c], A[p]] = [A[p], A[c]];
    const pv = A[c][c]; A[c] = A[c].map(x => x.div(pv));
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; A[r] = A[r].map((x, j) => x.sub(f.mul(A[c][j]))); }
  }
  return A.map(r => r.slice(n));
}
// studies: id -> {y: Fr, w: integer weight}. reviews: arrays of ids. exact GLS of IV review means.
function oracleGLS(reviews, st) {
  const k = reviews.length, W = reviews.map(r => r.reduce((s, id) => s + st[id].w, 0));
  const est = reviews.map((r, i) => r.reduce((s, id) => s.add(st[id].y.mul(F(st[id].w))), F(0)).div(F(W[i])));
  const S = reviews.map((ri, i) => reviews.map((rj, j) => {
    const sh = ri.filter(id => rj.includes(id)).reduce((s, id) => s + st[id].w, 0);
    return F(sh, W[i] * W[j]);
  }));
  const Si = invFr(S), one = Array(k).fill(F(1));
  const Sone = Si.map(r => r.reduce((s, x) => s.add(x), F(0)));
  const den = Sone.reduce((s, x) => s.add(x), F(0));
  const num = Sone.reduce((s, x, i) => s.add(x.mul(est[i])), F(0));
  return { mu: num.div(den).num(), v: F(1).div(den).num(), est: est.map(e => e.num()), one };
}

test('ivPool: hand case', () => {
  const r = OP.ivPool([1, 3], [1, 1]);          // equal weights
  near(r.mu, 2, 1e-12); near(r.se, Math.SQRT1_2, 1e-12);
  near(r.hi - r.lo, 2 * Z * Math.SQRT1_2, 1e-12);
});

test('hand case: two reviews sharing study 2 (exact cov), mu=0.608, var=0.12', () => {
  const effects = { a: { y: 0.2, se: 1 }, b: { y: 0.5, se: 0.5 }, c: { y: 0.8, se: 0.5 } };
  const reviews = [{ label: 'A', study_ids: ['a', 'b'] }, { label: 'B', study_ids: ['b', 'c'] }];
  const r = OP.analyse({ reviews, effects });
  near(r.reviewEst[0].mu, 0.44, 1e-12); near(r.reviewEst[1].mu, 0.65, 1e-12);
  near(r.cov[0][1], 0.1, 1e-12); near(r.cov[0][0], 0.2, 1e-12); near(r.cov[1][1], 0.125, 1e-12);
  near(r.glsExact.mu, 0.608, 1e-6); near(r.glsExact.se ** 2, 0.12, 1e-6);
  // naive: weights 5 and 8
  near(r.naive.mu, (5 * 0.44 + 8 * 0.65) / 13, 1e-12); near(r.naive.se ** 2, 1 / 13, 1e-12);
  // unique pool of a,b,c: weights 1,4,4
  near(r.unique.mu, (0.2 + 4 * 0.5 + 4 * 0.8) / 9, 1e-12); near(r.unique.se ** 2, 1 / 9, 1e-12);
});

test('identical reviews sharing all studies: adjusted CI equals the single-review CI', () => {
  const effects = { a: { y: 0.1, se: 0.3 }, b: { y: 0.4, se: 0.2 }, c: { y: -0.2, se: 0.5 } };
  const ids = ['a', 'b', 'c'];
  const reviews = [1, 2, 3].map(i => ({ label: 'R' + i, study_ids: ids.slice() }));
  const r = OP.analyse({ reviews, effects });
  const single = OP.ivPool(ids.map(i => effects[i].y), ids.map(i => effects[i].se));
  for (const k of ['unique', 'glsExact', 'glsApprox']) {
    near(r[k].mu, single.mu, 1e-6, k + ' mu'); near(r[k].lo, single.lo, 1e-5, k + ' lo'); near(r[k].hi, single.hi, 1e-5, k + ' hi');
  }
  near(r.naive.se, single.se / Math.sqrt(3), 1e-12);
  near(r.fpf.unique, 1 / Math.sqrt(3), 1e-9);   // naive CI is 1/sqrt(3) as wide
  near(r.fpf.glsExact, 1 / Math.sqrt(3), 1e-5);
});

test('review-level only, identical reviews: GLS from set overlap returns the single-review CI', () => {
  const reviews = [1, 2, 3, 4].map(i => ({ label: 'R' + i, study_ids: ['x', 'y', 'z'] }));
  const r = OP.analyse({ reviews, estimates: [{ est: 0.5, se: 0.1 }, { est: 0.5, se: 0.1 }, { est: 0.5, se: 0.1 }, { est: 0.5, se: 0.1 }] });
  near(r.glsApprox.mu, 0.5, 1e-9); near(r.glsApprox.se, 0.1, 1e-6);
  near(r.naive.se, 0.05, 1e-12); near(r.fpf.glsApprox, 0.5, 1e-5);
});

test('disjoint reviews: adjusted equals naive (all methods)', () => {
  const effects = { a: { y: 0.1, se: 0.3 }, b: { y: 0.4, se: 0.2 }, c: { y: -0.2, se: 0.5 }, d: { y: 0.3, se: 0.25 } };
  const reviews = [{ label: 'A', study_ids: ['a', 'b'] }, { label: 'B', study_ids: ['c', 'd'] }];
  const r = OP.analyse({ reviews, effects });
  for (const k of ['unique', 'glsExact', 'glsApprox']) {
    near(r[k].mu, r.naive.mu, 1e-9, k); near(r[k].se, r.naive.se, 1e-9, k); near(r.fpf[k], 1, 1e-9, k);
  }
  const r2 = OP.analyse({ reviews, estimates: [{ est: 0.2, se: 0.15 }, { est: 0.1, se: 0.2 }] });
  near(r2.glsApprox.se, r2.naive.se, 1e-9); near(r2.fpf.glsApprox, 1, 1e-9);
});

test('oracle: exact-rational GLS equals the module (6 random-ish designs, 2 to 4 reviews)', () => {
  // integer weights w = 1,2,4,5,8,10 -> se = 1/sqrt(w) would be irrational, so pass se=sqrt(1/w) and compare to 1e-9
  const ws = { s1: 1, s2: 2, s3: 4, s4: 5, s5: 8, s6: 10 };
  const ys = { s1: [1, 5], s2: [1, 2], s3: [3, 10], s4: [-1, 4], s5: [1, 3], s6: [0, 1] }; // rational y
  const designs = [
    [['s1', 's2', 's3'], ['s3', 's4']],
    [['s1', 's2'], ['s2', 's3', 's4'], ['s4', 's5', 's6']],
    [['s1', 's2', 's3'], ['s2', 's3', 's4'], ['s3', 's4', 's5'], ['s1', 's5', 's6']],
    [['s1', 's2'], ['s3', 's4', 's5']],
    [['s1', 's2', 's3', 's4'], ['s1', 's5']],
    [['s2', 's4', 's6'], ['s1', 's4'], ['s3', 's4', 's5']]
  ];
  for (const d of designs) {
    const st = {}, effects = {};
    for (const id of Object.keys(ws)) { st[id] = { y: F(ys[id][0], ys[id][1]), w: ws[id] }; effects[id] = { y: ys[id][0] / ys[id][1], se: Math.sqrt(1 / ws[id]) }; }
    const o = oracleGLS(d, st);
    const r = OP.analyse({ reviews: d.map((ids, i) => ({ label: 'R' + i, study_ids: ids })), effects });
    near(r.glsExact.mu, o.mu, 1e-6, 'mu'); near(r.glsExact.se ** 2, o.v, 1e-6, 'var');
    r.reviewEst.forEach((e, i) => near(e.mu, o.est[i], 1e-12, 'review est'));
  }
});

test('oracle: two-review closed form for the approximate covariance', () => {
  // reviews with n=4,6 studies sharing 2; est/se given. cov = |S|/sqrt(n1 n2) * se1 se2
  const reviews = [{ label: 'A', study_ids: ['1', '2', '3', '4'] }, { label: 'B', study_ids: ['3', '4', '5', '6', '7', '8'] }];
  const est = [{ est: 0.30, se: 0.10 }, { est: 0.50, se: 0.15 }];
  const v1 = 0.01, v2 = 0.0225, c = 2 / Math.sqrt(24) * 0.10 * 0.15;
  const w1 = (v2 - c) / (v1 + v2 - 2 * c), mu = w1 * 0.30 + (1 - w1) * 0.50, v = (v1 * v2 - c * c) / (v1 + v2 - 2 * c);
  const r = OP.analyse({ reviews, estimates: est });
  near(r.cov[0][1], c, 1e-12); near(r.glsApprox.mu, mu, 1e-6); near(r.glsApprox.se ** 2, v, 1e-8);
});

test('input validation: refuses honestly', () => {
  assert.equal(OP.analyse({ reviews: [{ label: 'A', study_ids: ['x'] }] }).ok, false);
  const reviews = [{ label: 'A', study_ids: ['x', 'y'] }, { label: 'B', study_ids: ['y', 'z'] }];
  assert.equal(OP.analyse({ reviews }).ok, false);                                 // nothing to pool
  assert.equal(OP.analyse({ reviews, estimates: [{ est: 1, se: 0.1 }] }).ok, false); // count mismatch
  assert.equal(OP.analyse({ reviews, estimates: [{ est: 1, se: 0 }, { est: 1, se: 1 }] }).ok, false);
  assert.equal(OP.analyse({ reviews, effects: { x: { y: 1, se: 1 }, y: { y: 1, se: 1 } } }).ok, false); // z missing
});

test('parse helpers', () => {
  const e = OP.parseEffects('# id, effect, se\nSmith 2010, 0.5, 0.1\nb;0.2;0.3\nbad line');
  assert.equal(e.effects['Smith 2010'].y, 0.5); assert.equal(e.effects.b.se, 0.3); assert.equal(e.errors.length, 1);
  const p = OP.parseEstimates('A: 0.5, 0.1\nB: -0.2, 0.3');
  assert.equal(p.length, 2); assert.equal(p[1].est, -0.2);
});
