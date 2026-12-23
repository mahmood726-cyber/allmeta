import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../shared/ma-core.js');
const C = require('../cumulative-estimators.js');
const opts = { method: 'ML', ci: 'classic', order: 'row' };

// Synthetic regression case. The profiled residual sum for two studies is
// (y2-y1)^2 / (v1+v2+2*t). At t=0 this profile has l'=0, l''=0.2578125.
for (const v2 of [8, 2.8284271247461903 ** 2]) {
  test(`stationary ML boundary minimum is excluded (variance ${v2})`, () => {
    const profile = t => -0.5 * (Math.log(1 + t) + Math.log(v2 + t) + 6.75 ** 2 / (1 + v2 + 2 * t));
    assert.ok(profile(0.001) > profile(0));
    const maxima = C.likelihoodMaxima([0, 6.75], [1, v2], false);
    assert.equal(maxima.length, 1);
    assert.ok(Math.abs(maxima[0] - 5.493441295515266) < 1e-6);
  });
}

test('stationary boundary minimum does not inflate result, CSV or R warning', () => {
  const studies = [{ label: 'A', yi: 0, vi: 1 }, { label: 'B', yi: 6.75, vi: 8 }];
  const result = C.analyze(studies, opts);
  assert.equal(result.steps[1].lik_maxima, 1);
  assert.ok(Math.abs(result.steps[1].tau2 - 5.493441295515266) < 1e-6);
  const rows = C.csv(result).trim().split('\r\n').map(row => JSON.parse('[' + row + ']'));
  assert.equal(rows[2][rows[0].indexOf('lik_maxima')], '1');
  assert.doesNotMatch(C.rCode(studies, opts), /likelihood has two maxima|tau2.init/);
});

test('stationary boundary maxima remain included for ML and REML', () => {
  assert.deepEqual(C.likelihoodMaxima([0, 2], [1, 1], false), [0]);
  assert.deepEqual(C.likelihoodMaxima([-1, 1], [2, 2], true), [0]);
});
