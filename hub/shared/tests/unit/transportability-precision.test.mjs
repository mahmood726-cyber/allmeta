import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const T = require('../../../../shared/transportability-v1.js');

// Two independent group means: Var(mean at x=0) = 1e-16/2,
// Var(mean at x=1) = 1. Their midpoint has variance (1 + 5e-17)/4.
// The line fits exactly, so PM tau2=0 and the KH floor q=1 (df=1).
for (const offset of [0, 1e7]) test(`unequal precisions retain the analytic uncertainty (offset ${offset})`, () => {
  const r = T.transport({ studies: [
    { est: 0.2, se: 1e-8, x: offset },
    { est: 0.2, se: 1e-8, x: offset },
    { est: 1.2, se: 1, x: offset + 1 },
  ], target: offset + 0.5 });
  assert.equal(r.ok, true, r.error);
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} vs ${expected}`);
  near(r.tau2, 0);
  near(r.q, 1);
  near(r.slope.est, 1);
  near(r.slope.se, 1);
  near(r.transported.est, 0.7);
  near(r.transported.se, 0.5);
  const critical = 1 / Math.tan(Math.PI * 0.025); // exact t_1 quantile
  near(r.transported.ciLo, 0.7 - critical / 2);
  near(r.transported.ciHi, 0.7 + critical / 2);
  assert.ok(Math.abs(r.atTrialMean.se / Math.sqrt(5e-17) - 1) < 1e-10);
});
