// Related-package register row 113 (metapower homogen_power, common-effect lines): the noncentrality is SD^2
// (1, 4, 9, 16, 25) whatever the number of studies k, so the "power" falls as studies are added. The power page
// copies these lines on purpose (they are pinned against R in powerma-metapower-r.test.mjs), in both columns.
// Kept; this test asks that the page says so and states the calibrated values:
//   true effects fixed, with variance SD^2 v between them: Q ~ non-central chi-square(k - 1, (k - 1) SD^2)
//   (Hedges and Pigott 2001: lambda = sum w (theta_i - theta_bar)^2);
//   true effects drawn from a normal distribution with that variance: Q ~ (1 + SD^2) chi-square(k - 1).
// Both are checked here by seeded simulation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const M = createRequire(import.meta.url)(join(here, '..', '..', '..', '..', 'powerma', 'metapower.js'));
function rng(seed) { let a = seed >>> 0; const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let spare = null; return () => { if (spare !== null) { const s = spare; spare = null; return s; } let x, y, r; do { x = 2 * u() - 1; y = 2 * u() - 1; r = x * x + y * y; } while (r >= 1 || r === 0); const m = Math.sqrt(-2 * Math.log(r) / r); spare = y * m; return x * m; }; }
const CHI95 = { 4: 9.48773, 9: 16.9190, 29: 42.5570 };                   // qchisq(0.95, df), printed tables
// rejection rate of the Q test. fixed = true: the k true effects are fixed, equally spaced, with sample variance
// (divisor k - 1) sd^2 v. fixed = false: they are drawn afresh from N(0, sd^2 v) in every replicate.
function sim(k, sd, fixed, reps, seed) {
  const z = rng(seed), v = 0.08, th = [];
  for (let i = 0; i < k; i++) th.push(i - (k - 1) / 2);
  const s = Math.sqrt(th.reduce((a, x) => a + x * x, 0) / (k - 1)); for (let i = 0; i < k; i++) th[i] *= sd * Math.sqrt(v) / s;
  let hit = 0; const y = new Array(k);
  for (let r = 0; r < reps; r++) { let m = 0; for (let i = 0; i < k; i++) { y[i] = (fixed ? th[i] : sd * Math.sqrt(v) * z()) + Math.sqrt(v) * z(); m += y[i]; } m /= k; let q = 0; for (let i = 0; i < k; i++) q += (y[i] - m) ** 2; if (q / v > CHI95[k - 1]) hit++; }
  return hit / reps;
}
const call = (k) => M.homogenPower({ effectSize: 0.2, studySize: 50, k, i2: 0.5, esType: 'd' });

test('row 113: the metapower lines are kept as R returns them (they fall from 5 to 30 studies)', () => {
  const a = call(5), b = call(30);
  assert.ok(Math.abs(a.r.fixed[2] - 0.6635) < 0.0005 && Math.abs(b.r.fixed[2] - 0.2967) < 0.0005);        // SD = 3: 0.66 -> 0.30
  for (let i = 0; i < 5; i++) assert.ok(b.r.fixed[i] < a.r.fixed[i]);
});

test('row 113: the page gives the calibrated values, and they agree with simulation', () => {
  for (const [k, sd] of [[5, 1], [10, 1], [30, 1], [5, 2], [10, 2]]) {
    const r = call(k); assert.ok(r.calibrated, 'homogenPower returns a "calibrated" member');
    const fx = r.calibrated.fixedEffects[sd - 1], rd = r.calibrated.randomDraws[sd - 1];
    const sf = sim(k, sd, true, 200000, 1130 + k + sd), sr = sim(k, sd, false, 200000, 2260 + k + sd);
    assert.ok(Math.abs(fx - sf) < 0.004, `k = ${k}, SD = ${sd}: fixed true effects ${fx} vs simulated ${sf}`);
    assert.ok(Math.abs(rd - sr) < 0.004, `k = ${k}, SD = ${sd}: drawn true effects ${rd} vs simulated ${sr}`);
    if (k > 2) assert.ok(Math.abs(r.r.fixed[sd - 1] - sf) > 0.1, 'metapower is far from the simulation');
  }
  // 30 studies, SD = 1 standard error: metapower 6.7%, calibrated 88.65% (fixed) and 84.9% (drawn)
  const r = call(30);
  assert.ok(Math.abs(r.r.fixed[0] - 0.0669) < 0.0005); assert.ok(Math.abs(r.calibrated.fixedEffects[0] - 0.8865) < 0.0005); assert.ok(Math.abs(r.calibrated.randomDraws[0] - 0.8488) < 0.0005);
  // with two studies (k - 1 = 1) metapower's lines are right
  const two = M.homogenPower({ effectSize: 0.2, studySize: 50, k: 2, i2: 0.5, esType: 'd' });
  two.r.fixed.forEach((f, i) => assert.ok(Math.abs(f - two.calibrated.fixedEffects[i]) < 1e-12));
  // calibrated values rise with the number of studies
  let prev = 0; for (const k of [2, 3, 5, 10, 20, 50]) { const x = call(k).calibrated.fixedEffects[0]; assert.ok(x > prev); prev = x; }
});

test('row 113: a visible note says that metapower\'s common-effect lines do not grow with k and gives the calibrated values', () => {
  const r = call(30), note = r.notes.find((t) => /whatever the number of studies/.test(t));
  assert.ok(note, 'note present: ' + JSON.stringify(r.notes));
  assert.match(note, /\(k − 1\) × SD²/); assert.match(note, /SD = 1: 88\.7% \(84\.9%\)/); assert.match(note, /not calibrated/);
  assert.equal(call(2).notes.some((t) => /whatever the number of studies/.test(t)), false, 'no note with two studies, where the lines are right');
});

// Second review (reviewer A), nit 1: "with two studies the lines are right" holds for fixed true effects only.
// If the two true effects are drawn from a normal distribution, Q ~ (1 + SD^2) chi-square(1):
// SD = 2: P(|Z| > 1.95996 / sqrt(5)) = P(|Z| > 0.8765) = 0.381, where the line shows 51.6%.
test('two studies: a note says the lines hold for fixed true effects and gives the power for drawn effects (SD = 2: 38.1%, line 51.6%)', () => {
  const r = M.homogenPower({ effectSize: 0.2, studySize: 50, k: 2, i2: 0.5, esType: 'd' });
  assert.ok(Math.abs(r.r.fixed[1] - 0.516) < 0.001); assert.ok(Math.abs(r.calibrated.randomDraws[1] - 0.381) < 0.001);
  const note = r.notes.find((t) => /two studies/i.test(t));
  assert.ok(note, JSON.stringify(r.notes));
  assert.match(note, /fixed/); assert.match(note, /drawn from a normal distribution/); assert.match(note, /SD = 2: 38\.1%/);
});
