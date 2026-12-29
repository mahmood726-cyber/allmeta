// Related-package register (R package metapower 0.2.2), rows 112, 114-118, 120, 122, 123: the "Power of a
// meta-analysis" panel of the power page (powerma/metapower.js) does not show these specific faults on the
// tested inputs. The panel returns two values: r (as metapower returns it, faults included, by design) and
// exact. Every expected value below is derived here: by a seeded simulation, or by the normal / chi-square
// formula evaluated with this file's own distribution functions (not the page's).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const M = createRequire(import.meta.url)(join(here, '..', '..', '..', '..', 'powerma', 'metapower.js'));

// ---- this file's own helpers ----
// Phi by Simpson's rule on the density (independent of the page's erfc)
function Phi(z) {
  if (z < -12) return 0; if (z > 12) return 1;
  const n = 20000, a = -12, h = (z - a) / n; let s = 0;
  const f = (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * f(a + i * h);
  return s * h / 3;
}
const Z975 = 1.959963984540054, Z95 = 1.6448536269514722;      // standard normal quantiles (tables)
const powerZ = (ncp) => 1 - Phi(Z975 - ncp) + Phi(-Z975 - ncp);
// seeded normal draws: mulberry32 + Box-Muller
function rng(seed) { let a = seed >>> 0; const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let spare = null; return () => { if (spare !== null) { const s = spare; spare = null; return s; } let x, y, r; do { x = 2 * u() - 1; y = 2 * u() - 1; r = x * x + y * y; } while (r >= 1 || r === 0); const m = Math.sqrt(-2 * Math.log(r) / r); spare = y * m; return x * m; }; }
// Q test rejection rate: k studies, y ~ N(mu, v + tau2), Q = sum (y - mean)^2 / v against crit (the register's
// own simulation for its checks C22 and C24, with more replicates)
function simQ(k, v, tau2, crit, reps, seed) {
  const z = rng(seed), sd = Math.sqrt(v + tau2); let hit = 0; const y = new Array(k);
  for (let r = 0; r < reps; r++) { let m = 0; for (let i = 0; i < k; i++) { y[i] = 0.2 + sd * z(); m += y[i]; } m /= k; let q = 0; for (let i = 0; i < k; i++) q += (y[i] - m) * (y[i] - m); if (q / v > crit) hit++; }
  return hit / reps;
}
// chi-square quantiles qchisq(0.95, df) from printed tables (Abramowitz and Stegun, table 26.8)
const CHI95 = { 1: 3.84146, 2: 5.99146, 4: 9.48773, 9: 16.9190, 29: 42.5570 };

test('row 112: random-effects power of the Q test, 30 studies, I2 = 0.5: the exact line agrees with simulation (0.85), not with 0.987', () => {
  const v = 4 / 50 + 0.04 / 100, r = M.homogenPower({ effectSize: 0.2, studySize: 50, k: 30, i2: 0.5, esType: 'd' });
  const sim = simQ(30, v, v, CHI95[29], 200000, 20261224);                     // I2 = 0.5 means tau2 = v
  assert.ok(Math.abs(sim - 0.8488) < 0.004, 'simulation ' + sim);              // Monte Carlo SE 0.0008
  assert.ok(Math.abs(r.exact.random - sim) < 0.004, `exact ${r.exact.random} vs simulated ${sim}`);
  assert.ok(Math.abs(r.r.random - 0.987) < 0.001, 'the metapower column still shows what R returns: ' + r.r.random);
  assert.ok(r.notes.some((t) => /exact power is P\(chi-square > c \(1 − I²\)\)/.test(t)), 'the page says which value is exact');
  // with 2 studies Q / (1 + tau2 / v) is chi-square(1) = Z^2: power = 2 (1 - Phi(sqrt(c (1 - I2))))
  const r2 = M.homogenPower({ effectSize: 0.2, studySize: 50, k: 2, i2: 0.75, esType: 'd' });
  assert.ok(Math.abs(r2.exact.random - 2 * (1 - Phi(Math.sqrt(CHI95[1] * 0.25)))) < 1e-6);
  // with 3 studies chi-square(2) has upper tail exp(-x / 2)
  const r3 = M.homogenPower({ effectSize: 0.2, studySize: 50, k: 3, i2: 0.6, esType: 'd' });
  assert.ok(Math.abs(r3.exact.random - Math.exp(-CHI95[2] * 0.4 / 2)) < 1e-6);
});

test('row 112: the exact line rises with the number of studies and with I2, and equals the level at I2 = 0', () => {
  let prev = 0;
  for (const k of [2, 3, 5, 10, 20, 50, 100, 300]) { const p = M.homogenPower({ effectSize: 0.2, studySize: 50, k, i2: 0.5, esType: 'd' }).exact.random; assert.ok(p > prev, `k = ${k}: ${p}`); prev = p; }
  prev = 0;
  for (const i2 of [0, 0.1, 0.3, 0.5, 0.75, 0.9, 0.99, 0.9999]) { const p = M.homogenPower({ effectSize: 0.2, studySize: 50, k: 10, i2, esType: 'd' }).exact.random; assert.ok(p > prev, `I2 = ${i2}: ${p}`); prev = p; }
  assert.ok(Math.abs(M.homogenPower({ effectSize: 0.2, studySize: 50, k: 10, i2: 0, esType: 'd' }).exact.random - 0.05) < 1e-12);
  assert.ok(M.homogenPower({ effectSize: 0.2, studySize: 50, k: 10, i2: 0.9999, esType: 'd' }).exact.random > 0.9999);
});

test('row 114: 1,000 participants per study (variance 0.004 rounds to 0.00): exact line is a number and agrees with simulation; the R column says NaN', () => {
  const r = M.homogenPower({ effectSize: 0.2, studySize: 1000, k: 10, i2: 0.5, esType: 'd' }), v = 4 / 1000 + 0.04 / 2000;
  assert.ok(Math.abs(r.exact.variance - v) < 1e-15);
  const sim = simQ(10, v, v, CHI95[9], 200000, 114);
  assert.ok(Math.abs(r.exact.random - sim) < 0.005, `exact ${r.exact.random} vs simulated ${sim}`);
  assert.ok(Number.isNaN(r.r.random)); assert.ok(r.notes.some((t) => /R returns NaN/.test(t)));
  // the power does not depend on the study size at all when I2 is given (Q / (1 + tau2 / v) is chi-square)
  for (const n of [10, 1e3, 1e6, 1e9]) assert.ok(Math.abs(M.homogenPower({ effectSize: 0.2, studySize: n, k: 10, i2: 0.5, esType: 'd' }).exact.random - r.exact.random) < 1e-12, 'n = ' + n);
});

test('row 115: every point of the power curve equals a direct call with that number of studies', () => {
  const base = { effectSize: 0.25, studySize: 40, i2: 0.5, esType: 'd' }, ks = [5, 10, 15, 20, 30, 50];
  const c = M.mpower({ ...base, k: 10 }).curve(ks);
  ks.forEach((k, i) => { const d = M.mpower({ ...base, k }); assert.ok(Math.abs(c[i].fixed - d.exact.fixed) < 1e-14 && Math.abs(c[i].random - d.exact.random) < 1e-14, 'pooled effect, k = ' + k); });
  for (const [fn, grid] of [['subgroupPower', [4, 6, 12, 30]], ['modPower', [4, 6, 12, 30]]]) {
    const g = { nGroups: 2, effectSizes: [0.1, 0.5], studySize: 80, i2: 0.5, esType: 'd' }, cc = M[fn]({ ...g, k: 6 }).curve(grid);
    grid.forEach((k, i) => { const d = M[fn]({ ...g, k }); assert.ok(Math.abs(cc[i].fixed - d.exact.fixed) < 1e-14 && Math.abs(cc[i].random - d.exact.random) < 1e-14, fn + ', k = ' + k); });
  }
});

test('row 116: odds ratio from a large 2x2 table: the exact column does not round the variance (0.516, not 0.432; and no power of exactly 1 from a variance of 0)', () => {
  // a b c d = 5050 4950 4950 5050: ln OR = 2 ln(5050 / 4950), v = 2 / 5050 + 2 / 4950; two studies
  const lnOR = 2 * Math.log(5050 / 4950), v = 2 / 5050 + 2 / 4950, want = powerZ(lnOR / Math.sqrt(v / 2));
  const r = M.mpower({ studySize: 20000, k: 2, i2: 0, esType: 'or', conTable: [5050, 4950, 4950, 5050] });
  assert.ok(Math.abs(want - 0.5160) < 0.0005); assert.ok(Math.abs(r.exact.fixed - want) < 1e-6, `${r.exact.fixed} vs ${want}`);
  // R: OR 1.041, log 0.04, variance 0.001 -> ncp 0.04 / sqrt(0.0005)
  assert.ok(Math.abs(r.r.fixed - powerZ(0.04 / Math.sqrt(0.0005))) < 1e-6); assert.ok(Math.abs(r.r.fixed - 0.432) < 0.001);
  assert.ok(r.notes.some((t) => /rounds the odds ratio, its logarithm and the variance to 3 decimals/.test(t)));
  // 80,000 per study, OR 1.0004: the variance 0.0002 rounds to 0.000. The exact column stays far below 1.
  const t = [20002, 19998, 19998, 20002], big = M.mpower({ studySize: 80000, k: 2, i2: 0, esType: 'or', conTable: t });
  const w = powerZ(2 * Math.log(20002 / 19998) / Math.sqrt((2 / 20002 + 2 / 19998) / 2));
  assert.ok(w < 0.06); assert.ok(Math.abs(big.exact.fixed - w) < 1e-6, `${big.exact.fixed} vs ${w}`);
});

test('row 117: correlation 0.0451, 103 per study, 10 studies: exact column uses atanh(r) (0.297), the R column the rounded z = 0.05 (0.353)', () => {
  const r = M.mpower({ effectSize: 0.0451, studySize: 103, k: 10, i2: 0, esType: 'r' });
  const want = powerZ(Math.atanh(0.0451) / Math.sqrt(0.01 / 10)), asR = powerZ(0.05 / Math.sqrt(0.01 / 10));
  assert.ok(Math.abs(r.exact.fixed - want) < 1e-6); assert.ok(Math.abs(want - 0.2974) < 0.0005);
  assert.ok(Math.abs(r.r.fixed - asR) < 1e-6); assert.ok(Math.abs(asR - 0.3526) < 0.0005);
  assert.ok(r.notes.some((t) => /rounds Fisher’s z to 2 decimals/.test(t)));
});

test('row 118: subgroup and moderator tests with odds ratios: the exact column uses unrounded log odds ratios and variances', () => {
  // two groups, tables 10 10 5 15 and 12 8 6 14 (40 per table, study size 80): between-groups chi-square(1) with
  // lambda = m / vbar * sum (ln OR_g - mean)^2, vbar the mean variance; power = P(|Z + sqrt(lambda)| > 1.96)
  const t1 = [10, 10, 5, 15], t2 = [12, 8, 6, 14], l = [Math.log(10 * 15 / (10 * 5)), Math.log(12 * 14 / (8 * 6))];
  const vbar = ((1 / 10 + 1 / 10 + 1 / 5 + 1 / 15) + (1 / 12 + 1 / 8 + 1 / 6 + 1 / 14)) / 2, ss = (l[0] - l[1]) ** 2 / 2;
  const s = M.subgroupPower({ nGroups: 2, studySize: 80, k: 24, i2: 0, esType: 'or', conTables: [t1, t2] });
  assert.ok(Math.abs(s.exact.fixed - powerZ(Math.sqrt(24 / vbar * ss))) < 1e-6);
  const m = M.modPower({ nGroups: 2, studySize: 80, k: 24, i2: 0, esType: 'or', conTables: [t1, t2] });
  assert.ok(Math.abs(m.exact.fixed - powerZ(Math.sqrt(12 / vbar * ss))) < 1e-6);
  assert.ok(Math.abs(s.exact.variance - vbar) < 1e-15); assert.notEqual(s.r.variance, s.exact.variance);
  // random effects, I2 = 0.5: tau2 = vbar, so lambda halves
  const sr = M.subgroupPower({ nGroups: 2, studySize: 80, k: 24, i2: 0.5, esType: 'or', conTables: [t1, t2] });
  assert.ok(Math.abs(sr.exact.random - powerZ(Math.sqrt(24 / (2 * vbar) * ss))) < 1e-6);
});

test('rows 120, 122, 123: the significance level, the number of studies and I2 are checked, with a message that states the real limit', () => {
  const base = { effectSize: 0.3, studySize: 40, k: 10, i2: 0.5, esType: 'd' };
  for (const fn of ['mpower', 'homogenPower']) {
    for (const p of [5, 1, 0, -0.05, NaN]) assert.throws(() => M[fn]({ ...base, p }), (e) => e.refusal === true && /between 0 and 1/.test(e.message), `${fn} p = ${p}`);
    for (const k of [2.5, 1, 0, -3, NaN, Infinity]) assert.throws(() => M[fn]({ ...base, k }), (e) => e.refusal === true && /whole number of at least 2/.test(e.message), `${fn} k = ${k}`);
    assert.throws(() => M[fn]({ ...base, i2: 0.99995 }), (e) => e.refusal === true && /between 0 and 0\.9999/.test(e.message) && !/greater than 1/.test(e.message));
    assert.throws(() => M[fn]({ ...base, i2: 50 }), (e) => e.refusal === true);                      // a percentage is refused, not used
    assert.ok(Number.isFinite(M[fn]({ ...base, i2: 0.9999 }).exact.random)); assert.ok(Number.isFinite(M[fn]({ ...base, i2: 0 }).exact.random));
  }
  for (const fn of ['subgroupPower', 'modPower']) {
    const g = { nGroups: 2, effectSizes: [0.1, 0.5], studySize: 80, k: 6, i2: 0.5, esType: 'd' };
    assert.throws(() => M[fn]({ ...g, k: 6.5 }), (e) => e.refusal === true); assert.throws(() => M[fn]({ ...g, p: 5 }), (e) => e.refusal === true);
    assert.throws(() => M[fn]({ ...g, nGroups: 2.5 }), (e) => e.refusal === true);
    assert.throws(() => M[fn]({ ...g, effectSizes: undefined }), (e) => e.refusal === true && /Enter one expected effect size for each/.test(e.message));    // row 124's message is reachable here
  }
});

test('neighbours: pooled-effect power for d by hand; the level at no effect; rises with study size and (common effect) with studies; huge studies', () => {
  // d = 0.25, 40 per study, 10 studies: v = 4 / 40 + 0.0625 / 80, ncp = 0.25 / sqrt(v / 10)
  const v = 4 / 40 + 0.0625 / 80, r = M.mpower({ effectSize: 0.25, studySize: 40, k: 10, i2: 0, esType: 'd' });
  assert.ok(Math.abs(r.exact.fixed - powerZ(0.25 / Math.sqrt(v / 10))) < 1e-6);
  assert.ok(r.exact.random < r.exact.fixed && r.exact.fixed - r.exact.random < 0.06, 'I2 = 0: the random-effects test (tau2 estimated, never below 0) is a little less powerful than the common-effect test');
  const one = M.mpower({ effectSize: 0.25, studySize: 40, k: 10, i2: 0, esType: 'd', testType: 'one-tailed' });
  assert.ok(Math.abs(one.exact.fixed - (1 - Phi(Z95 - 0.25 / Math.sqrt(v / 10)))) < 1e-6);
  assert.ok(Math.abs(M.mpower({ effectSize: 0, studySize: 40, k: 10, i2: 0.5, esType: 'd' }).exact.fixed - 0.05) < 1e-12);
  let pf = 0, pr = 0;
  for (const n of [4, 10, 40, 100, 400, 4000, 40000]) { const x = M.mpower({ effectSize: 0.1, studySize: n, k: 8, i2: 0.75, esType: 'd' }).exact; assert.ok(x.fixed >= pf && x.random >= pr, 'n = ' + n); pf = x.fixed; pr = x.random; }
  pf = 0;
  for (let k = 2; k <= 200; k++) { const x = M.mpower({ effectSize: 0.1, studySize: 40, k, i2: 0.5, esType: 'd' }).exact; assert.ok(x.fixed > pf, 'k = ' + k); pf = x.fixed; }
  // one million per study, d = 0.001: v = 4e-6 + 5e-13; metapower's 5-decimal rounding makes that 0
  const h = M.mpower({ effectSize: 0.001, studySize: 1e6, k: 10, i2: 0, esType: 'd' });
  assert.ok(Math.abs(h.exact.fixed - powerZ(0.001 / Math.sqrt((4e-6 + 1e-6 / 2e6) / 10))) < 1e-6); assert.ok(h.exact.fixed > 0.3 && h.exact.fixed < 0.4);
  // negative sizes are refused for d and r (the package takes the size of the effect), not turned into a power of 0
  assert.throws(() => M.mpower({ effectSize: -0.25, studySize: 40, k: 10, esType: 'd', testType: 'one-tailed' }), (e) => e.refusal === true && /0 or above/.test(e.message));
  assert.throws(() => M.mpower({ effectSize: -0.2, studySize: 40, k: 10, esType: 'r' }), (e) => e.refusal === true);
});

test('neighbours: Jackson-Turner random-effects power of the pooled-effect test against a seeded simulation (DerSimonian-Laird, equal variances)', () => {
  // k = 6, v = 0.1, I2 = 0.6 (tau2 = 0.15), true effect 0.35
  const k = 6, v = 0.1, tau2 = 0.15, mu = 0.35, z = rng(77), reps = 300000; let hit = 0;
  for (let r = 0; r < reps; r++) { const y = []; let m = 0; for (let i = 0; i < k; i++) { y.push(mu + Math.sqrt(v + tau2) * z()); m += y[i]; } m /= k;
    let q = 0; for (let i = 0; i < k; i++) q += (y[i] - m) ** 2; q /= v; const t2 = Math.max(0, (q - (k - 1)) / ((k - 1) / v)); if (Math.abs(m / Math.sqrt((v + t2) / k)) > Z975) hit++; }
  const sim = hit / reps, zc = M._qnormUpper(0.025), ncp = mu / Math.sqrt(v / k);
  const page = 1 - (M._cdfJT(zc, k, ncp, 0.6) - M._cdfJT(-zc, k, ncp, 0.6));
  assert.ok(Math.abs(page - sim) < 0.004, `page ${page} vs simulated ${sim}`);
});
