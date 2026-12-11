// Codex review of #879: Hartung-Knapp with two identical studies.
// R 4.5.1 / metafor 4.8 (webR), rma(yi, vi, test = "knha"):
//   yi = c(0, 0),     vi = c(1, 1): se 0, zval NaN, pval NaN (0/0)
//   yi = c(0.5, 0.5), vi = c(1, 1): se 0, zval Inf, pval 0
// The page returned p = 0 for the first (pT2 treated NaN like +Inf).
// Second finding (I^2 0 vs 75% at vi = c(1e-9, 1), yi = c(0, 2)) matches R and is pinned here:
//   metafor ML: tau2 5.96e-8, I2 1.19e-5 (the ML optimum is at tau2 ~ 0, logLik 6.52 vs -3.00 at 1.5);
//   REML/DL/PM: tau2 1.5, I2 75. The page's Q-based I2 is 75 for every estimator, as (Q - df)/Q is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const C = require('../../../../cumulative-subgroup/cumulative-estimators.js');
const mk = (y, v) => y.map((e, i) => ({ yi: e, vi: v[i], label: 's' + i, year: 2000 + i }));
const last = (r) => r.steps[r.steps.length - 1];

test('HK, two identical zero studies: p is NaN as in R, not 0', () => {
  const s = last(C.analyze(mk([0, 0], [1, 1]), { method: 'REML', ci: 'HK', order: 'row' }));
  assert.ok(Number.isNaN(s.stat), 'stat NaN');
  assert.ok(Number.isNaN(s.p), 'p should be NaN, got ' + s.p);
  assert.ok(Number.isNaN(C._pT2(NaN, 1)));
});

test('HK, two identical nonzero studies: p is 0 as in R', () => {
  const s = last(C.analyze(mk([0.5, 0.5], [1, 1]), { method: 'REML', ci: 'HK', order: 'row' }));
  assert.equal(s.stat, Infinity);
  assert.equal(s.p, 0);
  assert.equal(C._pT2(Infinity, 3), 0);
});

test('I^2 at vi = (1e-9, 1), yi = (0, 2) matches metafor per estimator', () => {
  for (const [m, tau2, i2] of [['REML', 1.5, 75], ['DL', 1.5, 75], ['PM', 1.5, 75], ['ML', 0, 0]]) {
    const s = last(C.analyze(mk([0, 2], [1e-9, 1]), { method: m, ci: 'classic', order: 'row' }));
    assert.ok(Math.abs(s.tau2 - tau2) < 1e-5, m + ' tau2 ' + s.tau2);
    assert.ok(Math.abs(s.I2_tau2 - i2) < 1e-4, m + ' I2_tau2 ' + s.I2_tau2);
    assert.ok(Math.abs(s.I2 - 75) < 1e-6, m + ' Q-based I2 ' + s.I2);
  }
});

// Codex re-review: the original report used SE 1e-9 (variance 1e-18), not variance 1e-9. There the typical
// within-study variance s2 = df * sum(w) / (sum(w)^2 - sum(w^2)) cancelled to Inf, so the tau^2-based I^2 was 0
// for every estimator even with tau^2 = 1.5. Exact arithmetic: sum(w)^2 - sum(w^2) = 2e18, s2 = (1e18 + 1) / 2e18,
// so REML/PM/HE/EB (tau^2 1.5) give I^2 75 and SJ (tau^2 4/3) gives 72.73. metafor 4.8 is no reference at this
// input: rma(yi = c(0, 2), sei = c(1e-9, 1)) warns about the variance ratio and reports QE 131 (exact: 4) and
// I^2 99.49. DL and HS tau^2 cancel inside shared ma-core (as on main) and are not pinned here.
test('I^2 at SE (1e-9, 1), yi = (0, 2): s2 no longer cancels', () => {
  for (const [m, tau2] of [['REML', 1.5], ['PM', 1.5], ['HE', 1.5], ['EB', 1.5], ['SJ', 4 / 3]]) {
    const s = last(C.analyze(mk([0, 2], [1e-18, 1]), { method: m, ci: 'classic', order: 'row' }));
    const s2 = (1e18 + 1) / 2e18, want = 100 * tau2 / (tau2 + s2);
    assert.ok(Math.abs(s.tau2 - tau2) < 1e-9, m + ' tau2 ' + s.tau2);
    assert.ok(Math.abs(s.I2_tau2 - want) < 1e-9, m + ' I2_tau2 ' + s.I2_tau2 + ' want ' + want);
    assert.equal(s.Q, 4);
    assert.equal(s.I2, 75);
  }
});
