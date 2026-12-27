// gsdesign (shared/gsdesign.js): two looks very close in information.
// The Jennison-Turnbull grid at r = 18 (gsDesign's default, which the engine reproduces) cannot resolve the move of the
// Z-statistic between two looks whose information differs by about 0.1% or less. gsDesign 4.0.0 (R 4.6.0, 24 Dec 2026)
// then returns bounds that do not spend the stated alpha, with no warning (sfLDPocock, timing 0.5, 0.5005, 1: 0.024877
// for 0.025; gsProbability at 0.5, 0.5001, 1 with bounds 2.5, 2.5, 2.0: 0.032523 for a true 0.025945), or stops with
// "f() values at end points not of opposite sign". The engine did the same. It now refines the grid for such looks and
// refuses looks too close even for the refined grid. Designs with ordinary spacing keep r = 18 and gsDesign's numbers.
// Reference here: an independent recursion (Brownian increments, 5-point Gauss-Legendre panels a quarter of the
// increment SD wide), which gives 0.0499995 for the Pocock constant 2.41318 at five equal looks (tabulated 0.05).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const G = require('../../../../shared/gsdesign.js');

const GX = [-0.9061798459386640, -0.5384693101056831, 0, 0.5384693101056831, 0.9061798459386640];
const GW = [0.2369268850561891, 0.4786286704993665, 0.5688888888888889, 0.4786286704993665, 0.2369268850561891];
function erfc(x) {
  const z = Math.abs(x); let r;
  if (z < 2.5) { let s = z, t = z; for (let n = 1; n < 200; n++) { t *= -z * z / n; const a = t / (2 * n + 1); s += a; if (Math.abs(a) < 1e-18 * Math.abs(s)) break; } r = 1 - 2 / Math.sqrt(Math.PI) * s; }
  else { let f = 0; for (let n = 120; n >= 1; n--) f = n / 2 / (z + f); r = Math.exp(-z * z) / Math.sqrt(Math.PI) / (z + f); }
  return x >= 0 ? r : 2 - r;
}
const pUp = x => 0.5 * erfc(x / Math.SQRT2), pLo = x => 0.5 * erfc(-x / Math.SQRT2);
function grid(lo, hi, w) {
  const n = Math.max(1, Math.ceil((hi - lo) / w)), hw = (hi - lo) / n / 2, x = [], ww = [];
  for (let i = 0; i < n; i++) { const mid = lo + (2 * i + 1) * hw; for (let j = 0; j < 5; j++) { x.push(mid + GX[j] * hw); ww.push(GW[j] * hw); } }
  return { x, w: ww };
}
// first-crossing probabilities of upper bounds b (and lower bounds a) at information t, drift 0
function exact(t, b, a) {
  const K = t.length, rt = t.map(Math.sqrt), up = new Array(K).fill(0), lo = new Array(K).fill(0);
  a = a || t.map(() => -Infinity);
  up[0] = pUp(b[0]); lo[0] = pLo(a[0]);
  const sd = t.slice(1).map((x, i) => Math.sqrt(x - t[i]));
  const L = k => Math.max(a[k] * rt[k], -9 * rt[k]), U = k => Math.min(b[k] * rt[k], 9 * rt[k]);
  let g = grid(L(0), U(0), Math.min(rt[0], sd[0]) / 4);
  let h = g.x.map((x, i) => g.w[i] * Math.exp(-0.5 * x * x / t[0]) / rt[0] * 0.3989422804014327);
  for (let k = 1; k < K; k++) {
    const s = sd[k - 1]; let su = 0, sl = 0;
    for (let i = 0; i < h.length; i++) { su += h[i] * pUp((b[k] * rt[k] - g.x[i]) / s); if (a[k] > -Infinity) sl += h[i] * pLo((a[k] * rt[k] - g.x[i]) / s); }
    up[k] = su; lo[k] = sl;
    if (k < K - 1) {
      const g2 = grid(L(k), U(k), Math.min(s, sd[k]) / 4), c = 0.3989422804014327 / s;
      const h2 = g2.x.map((xj, j) => { let acc = 0; for (let i = 0; i < h.length; i++) { const z = (xj - g.x[i]) / s; if (z > -39 && z < 39) acc += h[i] * Math.exp(-0.5 * z * z); } return g2.w[j] * c * acc; });
      g = g2; h = h2;
    }
  }
  return { up, lo };
}
const sum = v => v.reduce((x, y) => x + y, 0);

test('reference self-check: Pocock constant 2.41318 at five equal looks spends 0.05 two-sided', () => {
  const t = [0.2, 0.4, 0.6, 0.8, 1], e = exact(t, t.map(() => 2.41318), t.map(() => -2.41318));
  assert.ok(Math.abs(sum(e.up) + sum(e.lo) - 0.05) < 2e-6);
});

const CLOSE = [];
for (const gap of [0.001, 0.0005, 0.0002, 0.0001]) {
  CLOSE.push([0.5, 0.5 + gap, 1]);
  CLOSE.push([0.25, 0.5, 0.75, 0.75 + gap, 1]);
}
for (const family of ['LDOF', 'LDPocock']) for (const testType of [1, 2]) {
  test(`${family}, test.type ${testType}: looks 0.0001 to 0.001 apart spend the stated alpha (within 2e-6 on each side)`, () => {
    for (const timing of CLOSE) {
      const d = G.design({ testType, alpha: 0.025, beta: 0.1, timing, sfu: { family, param: 1 } });
      const e = exact(d.nI, d.upper.bound, testType === 2 ? d.lower.bound : null);
      assert.ok(Math.abs(sum(e.up) - 0.025) < 2e-6, `${timing}: upper ${sum(e.up)}`);
      if (testType === 2) assert.ok(Math.abs(sum(e.lo) - 0.025) < 2e-6, `${timing}: lower ${sum(e.lo)}`);
      // each look spends its own share
      const cum = d.upper.spend; e.up.forEach((p, k) => assert.ok(Math.abs(p - cum[k]) < 2e-6, `${timing} look ${k + 1}: ${p} vs ${cum[k]}`));
    }
  });
}

test('non-binding futility with a close pair of looks: alpha 0.025 and power 0.9 hold', () => {
  for (const timing of [[0.5, 0.5003, 1], [0.25, 0.5, 0.75, 0.7501, 1]]) {
    const d = G.design({ testType: 4, alpha: 0.025, beta: 0.1, timing, sfu: { family: 'LDPocock' }, sfl: { family: 'HSD', param: -2 } });
    assert.ok(Math.abs(sum(exact(d.nI, d.upper.bound).up) - 0.025) < 2e-6);
    assert.ok(Math.abs(sum(d.upper.prob[1]) - 0.9) < 1e-5);
  }
});

test('ordinary spacing keeps the r = 18 grid (gsDesign numbers unchanged)', () => {
  for (const timing of [[0.5, 1], [0.5, 0.51, 1], [0.1, 0.85, 1], [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1], [0.7, 0.71, 0.72, 1]])
    assert.equal(G.design({ testType: 1, timing, sfu: { family: 'LDOF', param: 1 } }).r, 18, String(timing));
  // gsDesign 4.0.0: gsDesign(k = 3, test.type = 1, timing = c(.5, .51, 1), sfu = sfLDOF)$upper$bound = 2.9626 3.0049 1.9697
  const b = G.design({ testType: 1, timing: [0.5, 0.51, 1], sfu: { family: 'LDOF', param: 1 } }).upper.bound;
  [2.9626, 3.0049, 1.9697].forEach((v, i) => assert.ok(Math.abs(b[i] - v) < 6e-5, `${b[i]} vs ${v}`));
});

test('looks too close for the refined grid are refused by name, not with a root-finder message', () => {
  for (const timing of [[0.5, 0.50001, 1], [0.5, 0.999999, 1]])
    assert.throws(() => G.design({ testType: 1, timing, sfu: { family: 'LDOF', param: 1 } }), /too close in information .* merge them/);
});
