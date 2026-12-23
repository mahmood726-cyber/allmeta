import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../shared/ma-core.js');
const C = require('../cumulative-estimators.js');
const studies = [{ label: 'A', yi: 0, vi: 0.01 }, { label: 'B', yi: 3, vi: 1 }];
const opts = { method: 'ML', ci: 'classic', order: 'row' };
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} vs ${expected}`);

test('two-study ML detects both boundary and interior profile maxima', () => {
  const maxima = C.likelihoodMaxima([0, 3], [0.01, 1], false);
  assert.equal(maxima.length, 2);
  assert.equal(maxima[0], 0);
  // R profile log likelihood, independently evaluated for this synthetic regression case.
  near(maxima[1], 1.62328840);
  const profile = t => {
    const weights = studies.map(s => 1 / (s.vi + t));
    const mu = weights.reduce((sum, w, i) => sum + w * studies[i].yi, 0) / weights.reduce((a, b) => a + b);
    const ll = -0.5 * studies.reduce((sum, s) => sum + Math.log(2 * Math.PI * (s.vi + t)) + (s.yi - mu) ** 2 / (s.vi + t), 0);
    return { mu, ll };
  };
  near(profile(maxima[0]).mu, 0.02970297);
  near(profile(maxima[0]).ll, -3.99073752);
  near(profile(maxima[1]).mu, 1.15112811);
  near(profile(maxima[1]).ll, -3.62257664);
});

test('two-study ML result and CSV report both maxima without changing the global estimate', () => {
  const result = C.analyze(studies, opts);
  assert.equal(result.steps[0].lik_maxima, null);
  assert.equal(result.steps[1].lik_maxima, 2);
  near(result.steps[1].tau2, 1.62328840);
  near(result.steps[1].est, 1.15112811);
  const rows = C.csv(result).trim().split('\r\n').map(row => JSON.parse('[' + row + ']'));
  const col = rows[0].indexOf('lik_maxima');
  assert.equal(rows[1][col], '');
  assert.equal(rows[2][col], '2');
});

test('two-study ML R export warns and includes the step-2 restart', () => {
  const code = C.rCode(studies, opts);
  assert.match(code, /likelihood has two maxima/);
  assert.match(code, /for \(s in list\(c\(2, 1\.623288/);
  assert.match(code, /control = list\(tau2.init = s\[2\]\)/);
});

test('single-maximum two-study ML and REML still report one maximum', () => {
  for (const method of ['ML', 'REML']) {
    const result = C.analyze([{ yi: 0, vi: 1 }, { yi: 0.1, vi: 1 }], { ...opts, method });
    assert.equal(result.steps[1].lik_maxima, 1);
  }
});
