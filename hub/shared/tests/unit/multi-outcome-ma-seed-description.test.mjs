import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const core = require('../../../../shared/ma-core.js');
const M = require('../../../../shared/multi-outcome-ma.js');

test('K-variate seed helper uses REML on inputs that distinguish it from DL', () => {
  // Synthetic numerical counterexample, not clinical study results.
  const yi = [0, 0.1, 1];
  const vi = [0.01, 0.04, 0.36];
  const studies = yi.map((y, i) => ({ y: [y], se: [Math.sqrt(vi[i])], V: [[vi[i]]] }));
  const tau2 = M.fitUnivariatePerOutcome(studies, 1)[0].tau2;
  assert.equal(tau2, 0);
  assert.equal(tau2, core.tau2REML(yi, vi));
  assert.ok(Math.abs(core.tau2DL(yi, vi) - 0.01817073170731708) < 1e-12);
  assert.notEqual(tau2, core.tau2DL(yi, vi));
});

test('K-variate seed comments identify the REML estimator used by the helper', () => {
  const comments = M.fitKvariate.toString().match(/\/\/[^\n]*/g).join('\n');
  assert.doesNotMatch(comments, /\bDL\b|DerSimonian/i);
  assert.match(comments, /Seed from per-outcome REML/);
  assert.match(comments, /Starts: the REML seed/);
});
