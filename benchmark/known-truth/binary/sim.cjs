// Data-generating model of PROTOCOL.md, Part 1. Deterministic: dataset = f(cell index, repetition).
'use strict';
function xoshiro(seedA, seedB) { // xoshiro128**, seeded by splitmix32 of the two integers
  let h = (seedA * 0x9E3779B1 + seedB * 0x85EBCA6B + 0x1234567) >>> 0;
  const sm = () => { h = (h + 0x9E3779B9) >>> 0; let z = h; z = Math.imul(z ^ (z >>> 16), 0x85EBCA6B); z = Math.imul(z ^ (z >>> 13), 0xC2B2AE35); return (z ^ (z >>> 16)) >>> 0; };
  let s0 = sm(), s1 = sm(), s2 = sm(), s3 = sm();
  const rotl = (x, k) => (x << k) | (x >>> (32 - k));
  const next = () => { const r = Math.imul(rotl(Math.imul(s1, 5), 7), 9) >>> 0, t = s1 << 9; s2 ^= s0; s3 ^= s1; s1 ^= s2; s0 ^= s3; s2 ^= t; s3 = rotl(s3, 11); return r; };
  const u = () => (next() + 0.5) / 4294967296;
  let spare = null;
  const norm = () => { if (spare !== null) { const v = spare; spare = null; return v; } const a = Math.sqrt(-2 * Math.log(u())), b = 2 * Math.PI * u(); spare = a * Math.sin(b); return a * Math.cos(b); };
  const binom = (n, p) => { // inversion from the mode-free recursion; n <= a few thousand
    if (p <= 0) return 0; if (p >= 1) return n; if (p > 0.5) return n - binom(n, 1 - p);
    const q = 1 - p, r = p / q; let x = 0, f = Math.exp(n * Math.log(q)), U = u();
    if (f === 0) { let c = 0; for (let i = 0; i < n; i++) if (u() < p) c++; return c; }
    while (U > f && x < n) { U -= f; x++; f *= r * (n - x + 1) / x; }
    return x;
  };
  return { u, norm, binom };
}
const expit = (x) => 1 / (1 + Math.exp(-x)), logit = (p) => Math.log(p / (1 - p));
const GRID = [];
for (const k of [3, 5, 10, 20]) for (const p0 of [0.005, 0.02, 0.10]) for (const theta of [0, Math.log(0.5)]) for (const tau of [0, 0.3, 0.7]) for (const alloc of [1, 3])
  GRID.push({ id: GRID.length + 1, k, p0, theta, tau, alloc, sdBase: 0.5, re: 'normal' });
// Extended family used by the model-proposed conditions (adversarial/conditions.json); the grid uses the defaults.
function drawEffect(R, c) {
  if (c.re === 'skew') { const e = -Math.log(R.u()) - 1; return c.theta + c.tau * e; }                       // shifted exponential, mean 0, sd 1
  if (c.re === 'twocluster') { return c.theta + c.tau * (R.u() < 0.5 ? -1 : 1); }                              // two points at +-1 sd
  if (c.re === 't3') { const z = R.norm(), w = (R.norm() ** 2 + R.norm() ** 2 + R.norm() ** 2) / 3; return c.theta + c.tau * z / Math.sqrt(w) / Math.sqrt(3); } // t3 scaled to sd 1
  return c.theta + c.tau * R.norm();
}
function dataset(c, rep, seedBase) {
  const R = xoshiro((seedBase || 20261226) + c.id * 7919, rep), rows = [];
  const nMin = c.nMin || 50, nMax = c.nMax || 1000;
  for (let i = 0; i < c.k; i++) {
    let N = Math.round(Math.exp(Math.log(nMin) + R.u() * (Math.log(nMax) - Math.log(nMin))));
    if (c.dominant && i === 0) N = Math.round(c.dominant * nMax);
    const n1 = Math.max(1, Math.round(N * c.alloc / (c.alloc + 1))), n0 = Math.max(1, N - n1);
    let a = logit(c.p0) + c.sdBase * R.norm();
    let th = drawEffect(R, c);
    if (c.sizeEffect) th += c.sizeEffect * (Math.log(N) - (Math.log(nMin) + Math.log(nMax)) / 2);            // effect drifts with log size
    if (c.sizeBase) a += c.sizeBase * (Math.log(N) - (Math.log(nMin) + Math.log(nMax)) / 2);                  // baseline risk drifts with log size
    const e0 = R.binom(n0, expit(a - th / 2)), e1 = R.binom(n1, expit(a + th / 2));
    rows.push({ e1, n1, e0, n0 });
  }
  return rows;
}
module.exports = { GRID, dataset, xoshiro };
