// p-curve/hmp.js (harmonic mean p-value) against validation/hmp/reference.json: base R (closed form, repeated
// convolution, Nolan's stable integral) and the C code of FMStable; and against numbers printed in the sources.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const H = createRequire(import.meta.url)(join(root, 'p-curve', 'hmp.js'));
const ref = JSON.parse(readFileSync(join(root, 'validation', 'hmp', 'reference.json'), 'utf8'));
const eq = (k) => Array(k).fill(1 / k), rel = (a, b) => Math.abs(a / b - 1);
const near = (a, b, tol, what) => assert.ok(rel(a, b) < tol, `${what}: ${a} against ${b}`);

test('exact null distribution equals the closed form and the repeated convolution in R (k = 2 to 20, unequal weights)', () => {
  assert.equal(ref.exact.length, 36); assert.equal(ref.weighted.rows.length, 6);
  for (const x of ref.exact) near(H.exactTail(x.h, eq(x.k)).p, x.p, x.k <= 3 ? 1e-12 : 5e-8, `k ${x.k} h ${x.h}`);
  for (const x of ref.weighted.rows) near(H.exactTail(x.h, ref.weighted.w).p, x.p, 1e-12, `weighted h ${x.h}`);
});
test('Landau tail equals Nolan\'s integral in R and the FMStable C code that harmonicmeanp calls', () => {
  assert.equal(ref.landau.length, 35); assert.equal(ref.fmstable.rows.length, 72);
  for (const x of ref.landau) near(H.landauTail(x.h, x.L).p, x.p, 1e-9, `L ${x.L} h ${x.h}`);
  for (const [L, h, p] of ref.fmstable.rows) near(H.landauTail(h, L).p, p, 2e-8, `FMStable L ${L} h ${h}`);
});
test('Wilson 2019 Table 1 (all 27 thresholds) and the harmonicmeanp vignette', () => {
  const T = { 1: ['0.040', '0.0094', '0.00099'], 2: ['0.036', '0.0092', '0.00099'], 3: ['0.034', '0.0090', '0.00099'], 4: ['0.031', '0.0088', '0.00098'], 5: ['0.029', '0.0086', '0.00098'], 6: ['0.027', '0.0084', '0.00098'], 7: ['0.026', '0.0083', '0.00098'], 8: ['0.024', '0.0081', '0.00098'], 9: ['0.023', '0.0080', '0.00097'] };
  for (const [e, row] of Object.entries(T)) [0.05, 0.01, 0.001].forEach((a, j) => assert.equal(H.landauThreshold(a, 10 ** e).toFixed(row[j].length - 2), row[j], `L 1e${e} alpha ${a}`));
  near(H.landauThreshold(0.05, 6524432), 0.02593083, 3e-7, 'vignette threshold');
  const wR = 312457 / 6524432; near(wR * H.landauTail(0.0008734522 / wR, 6524432).p, 0.001343897, 1e-6, 'vignette p');
});
test('bound under any dependence: Vovk and Wang Table 3 and R; the inequality behind it holds for unequal weights', () => {
  const T = { 3: 2.499192, 4: 2.321831, 5: 2.214749, 10: 1.980287, 20: 1.828861, 50: 1.693497, 100: 1.619631, 200: 1.561359, 400: 1.514096 };
  for (const [K, v] of Object.entries(T)) near(H.arbitraryFactor(Number(K)) / Math.log(K), v, 5e-7, `K ${K}`);
  for (const x of ref.aK) near(H.arbitraryFactor(x.K), x.a, 1e-10, `K ${x.K}`);
  let s = 7; const u = () => (s = (s * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 20000; i++) {
    const K = 2 + Math.floor(u() * 8), raw = Array.from({ length: K }, () => u() ** 3 + 1e-6), t = raw.reduce((a, b) => a + b), w = raw.map((v) => v / t), y = w.map((v) => v / u());
    const x = y.reduce((a, b) => a + b), c = u() * x / K, D = x - K * c;
    assert.ok(y.reduce((a, v) => a + Math.min(1, Math.max(0, v - c) / D), 0) >= 1 - 1e-12);
  }
});
test('comparison methods equal R; small p-values keep their digits', () => {
  const o = ref.other, r = H.fit(o.p);
  near(r.hmp, o.hmp, 1e-12, 'hmp'); near(r.pFisher, o.fisher, 1e-12, 'fisher'); near(r.pCauchy, o.cauchy, 1e-12, 'cauchy'); near(r.pBonferroni, o.bonferroni, 1e-12, 'bonferroni');
  const t = H.fit([1e-200, 0.5]); for (const k of ['hmp', 'pExact', 'pLandau', 'pCauchy', 'pBonferroni']) near(t[k], 2e-200, 1e-9, k);
});
test('thresholds invert the tails; order and scale of weights do not matter; equal weights are the unweighted answer', () => {
  const p = [0.02, 0.4, 0.07, 1, 0.2], w = [3, 1, 2, 1, 5], a = H.fit(p, w), b = H.fit([...p].reverse(), [...w].reverse()), c = H.fit(p, w.map((v) => v * 8));
  assert.deepEqual(a, b); assert.deepEqual(a, c); assert.deepEqual(H.fit(p, p.map(() => 7)), H.fit(p));
  for (const al of [0.5, 0.05, 0.001]) { near(H.exactTail(H.exactThreshold(al, eq(9)), eq(9)).p, al, 1e-9, 'exact'); near(H.landauTail(H.landauThreshold(al, 9), 9).p, al, 1e-9, 'landau'); }
  assert.ok(Number.isNaN(a.pCauchy));                                       // a p-value of exactly 1 has no Cauchy score
  assert.equal(H.fit([1, 1, 1]).pExact, 1);
});
test('probabilities stay between 0 and 1 and fall with h, up to 1000 p-values', () => {
  for (const k of [2, 5, 20, 200, 1000]) { let e0 = 2, l0 = 2; for (let u = 0; u <= 8; u += 0.05) {
    const h = Math.exp(-u), e = H.exactTail(h, eq(k)), l = H.landauTail(h, k).p;
    assert.ok(e.p > 0 && e.p <= e0 + 2e-8 && e.p <= 1 && e.error < 1e-7, `k ${k} h ${h}: ${e.p}`); assert.ok(l > 0 && l <= l0 + 2e-8 && l <= 1); e0 = e.p; l0 = l; } }
});
test('unusable input is refused in words', () => {
  for (const [a, m] of [[[[0.1]], /at least two/], [[[0.1, 0]], /exactly 0/], [[[0.1, 1.2]], /between 0 and 1/], [[[0.1, NaN]], /between 0 and 1/], [[[0.1, 0.2], [1]], /one weight/], [[[0.1, 0.2], [1, 0]], /positive/],
    [[[0.1, 0.2], [1, 1e-14]], /differ too much/], [[[0.1, 0.2], null, { alpha: 0.7 }], /significance level/], [[Array(1001).fill(0.1)], /at most 1000/]]) assert.throws(() => H.fit(...a), m);
});
test('the reference is sensitive: L off by one, or weights off by 0.01, no longer match R', () => {
  assert.ok(rel(H.landauTail(0.05, 6).p, ref.landau.find((x) => x.L === 5 && x.h === 0.05).p) > 1e-3);
  assert.ok(rel(H.exactTail(0.05, [0.59, 0.31, 0.1]).p, ref.weighted.rows.find((x) => x.h === 0.05).p) > 1e-6);
});
