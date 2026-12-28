// Anytime-valid check from symmetry alone (living-rob-pool/symmetry-anytime.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../symmetry-anytime.js');
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} got ${a}, expected ${b}`);
const eff = [-0.30, -0.25, -0.40, -0.20, -0.50, -0.35, -0.60, -0.45], v = [0.010, 0.014, 0.018, 0.012, 0.015, 0.012, 0.020, 0.011];
const rows = eff.map((yi, i) => ({ yi, vi: v[i] }));

test('one study: the average of 2 / (1 + exp(-2 m y / s2)) over the fixed m, which is 1 by symmetry', () => {
  near(S.logE([{ yi: 0.7, vi: 0.04 }], 0), 0, 1e-12);
});
test('two studies: equals the formula written out', () => {
  const r = [{ yi: 0.5, vi: 0.04 }, { yi: 0.2, vi: 0.09 }], ms = S.means(0.4); let e = 0;
  assert.equal(ms.length, 40);
  for (const m of ms) e += (2 / (1 + Math.exp(-2 * m * 0.5 / 0.13))) * (2 / (1 + Math.exp(-2 * m * 0.2 / 0.18))) / 40;
  near(Math.exp(S.logE(r, 0)), e, 1e-12);
});
test('exactly a martingale: averaged over all sign patterns the product is 1', () => {
  let s = 0; for (let b = 0; b < 256; b++) s += Math.exp(S.logE(rows.map((r, i) => ({ yi: (b >> i & 1 ? 1 : -1) * r.yi, vi: r.vi })), 0)) / 256;
  near(s, 1, 1e-10);
});
test('no finding is possible before the 6th study, and the sequence is unbounded there', () => {
  const big = Array.from({ length: 6 }, () => ({ yi: 50, vi: 0.01 })), r = S.sequence(big);
  assert.deepEqual(r.map((x) => x.crossed), [false, false, false, false, false, true]);
  assert.equal(r[4].lo, -Infinity); assert.ok(r[5].lo > 0);
});
test('limits are where the e-value reaches 20; a shift of the data shifts them', () => {
  const a = S.sequence(rows).at(-1), b = S.sequence(rows.map((r) => ({ ...r, yi: r.yi + 3 }))).at(-1);
  near(S.logE(rows, a.lo), Math.log(20), 1e-6); near(S.logE(rows, a.hi), Math.log(20), 1e-6);
  near(b.lo - a.lo, 3, 1e-6); near(b.hi - a.hi, 3, 1e-6);
  assert.equal(a.crossed, a.hi < 0 || a.lo > 0);
});
test('false alerts stay at or below 5% at a between-study SD of 1.5 (seeded)', () => {
  const g = S.rng(77), n = 4000; let hit = 0;
  for (let i = 0; i < n; i++) { const r = []; for (let k = 0; k < 20; k++) { const se = 0.1 + 0.4 * g.uniform(); r.push({ yi: Math.sqrt(se * se + 2.25) * g.normal(), vi: se * se }); } if (S.firstAlert(r) !== null) hit++; }
  assert.ok(hit / n <= 0.05 + 3 * Math.sqrt(0.05 * 0.95 / n), String(hit / n));
});
test('firstAlert agrees with the sequence; unusable input is refused', () => {
  const at = S.sequence(rows).findIndex((x) => x.crossed); assert.equal(S.firstAlert(rows), at < 0 ? null : at + 1);
  assert.throws(() => S.sequence([{ yi: 1, vi: 0 }]), /variance/i);
  assert.throws(() => S.sequence(rows, { scale: 0 }), /effect size/i);
  assert.throws(() => S.sequence(rows, { workingTau: -1 }), /SD/);
});
test('matches an independent base R calculation from normal densities', () => {
  const cases = JSON.parse(fs.readFileSync(new URL('./symmetry-anytime-r-validation.json', import.meta.url)));
  assert.equal(cases.length, 3);
  for (const c of cases) {
    const r = S.sequence(c.yi.map((yi, i) => ({ yi, vi: c.vi[i] })), { scale: c.scale[0], workingTau: c.wt[0] });
    r.forEach((x, i) => near(x.e / c.e[i], 1, 1e-9, 'e' + i));
    r.forEach((x, i) => {
      if (c.lower[i] === null) {
        assert.equal(x.lo, -Infinity); assert.equal(x.hi, Infinity);
      } else {
        near(x.lo, c.lower[i], 1e-7, 'lower' + i); near(x.hi, c.upper[i], 1e-7, 'upper' + i);
      }
    });
    near(r.at(-1).lo, c.lo[0], 1e-7, 'lo'); near(r.at(-1).hi, c.hi[0], 1e-7, 'hi');
  }
});

test('invalid inputs are refused consistently and cached tuning cannot be mutated', () => {
  for (const method of ['sequence', 'firstAlert', 'rScript']) {
    for (const yi of [NaN, Infinity, null, '0.1']) assert.throws(() => S[method]([{ yi, vi: 1 }]), /effect/);
    assert.throws(() => S[method](rows, { nullValue: NaN }), /null effect/);
  }
  assert.throws(() => S.logE(rows, NaN), /null effect/);
  assert.throws(() => { S.means(0.4)[0] = 10; }, TypeError);
});

test('inversion contains every accepted point, including narrow regions inside the effect range', () => {
  const cases = [
    { data: [-100, ...Array(12).fill(1.12345), 100], variance: 0.0001, options: { scale: 0.4, workingTau: 0 } },
    { data: [0.9, -0.2, 0.5, 0.1, 0.7, 0.4, 0.6, 0.3, 0.8, 0.2], variance: 0.01, options: {} },
  ];
  for (const { data, variance, options } of cases) {
    const input = data.map(yi => ({ yi, vi: Math.abs(yi) === 100 ? 1e8 : variance })), result = S.sequence(input, options).at(-1);
    let accepted = 0;
    for (let j = 0; j <= 2000; j++) {
      const theta = 0.5 + j / 2000;
      if (S.logE(input, theta, options) < Math.log(20)) {
        accepted++;
        assert.ok(result.lo <= theta && theta <= result.hi, `accepted ${theta} outside hull`);
      }
    }
    assert.ok(accepted > 0);
    assert.ok(Number.isFinite(result.lo) && Number.isFinite(result.hi));
  }
});
