// R-package bug bench, lane mf-models. Bug class: a stopping rule that depends on the unit of the outcome
// (metafor audit rows M03 and M11 are the same class in another package).
//
// prediction-interval-ma is a line-by-line port of pimeta 1.1.4. Its REML iteration stops when
// |change| / (1 + tau^2) < 1e-5. For outcomes in small units (tau^2 far below 1) that is an absolute rule, so the
// iteration stops at once on the DerSimonian-Laird start, and the same data in other units give another interval.
// The page says that it keeps pimeta's rule and offers "Iterate to convergence", which is off by default.
//
// The first test pins that the converged option does not depend on the unit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PI = require('../../../../shared/pima.js');

// BCG vaccine trials, log risk ratio (metafor dat.bcg), the example used across the bench.
const yi = [-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.0120, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173];
const vi = [0.3256, 0.1946, 0.4154, 0.0200, 0.0512, 0.0069, 0.2230, 0.0040, 0.0564, 0.0732, 0.0124, 0.5325, 0.0714];
const se = vi.map(Math.sqrt);
const SCALES = [1, 0.1, 0.01, 0.001];

function worst(opts) {
  const base = PI.pima(yi, se, opts);
  let max = 0;
  for (const c of SCALES) {
    const r = PI.pima(yi.map(y => y * c), se.map(s => s * c), opts);
    max = Math.max(max, Math.abs(r.lpi / c - base.lpi), Math.abs(r.upi / c - base.upi));
  }
  return max;
}

test('prediction-interval-ma, "Iterate to convergence": the HK interval is the same in every unit', () => {
  const d = worst({ method: 'HK', tight: true });
  assert.ok(d < 1e-5, `largest change of a limit after rescaling: ${d}`);
});

// Decided 24 Dec 2026: the default keeps pimeta's stopping rule (the numbers equal the R package) and the page shows a
// note when it differs from the converged interval (rbug-prediction-interval-converge-note.spec.mjs). So the default is
// pinned here as what it is: equal to pimeta, and unit-dependent by up to about 1% of a limit.
test('prediction-interval-ma, default (as pimeta): depends on the unit, by design; the page note covers it', () => {
  const d = worst({ method: 'HK' });
  assert.ok(d > 1e-3 && d < 0.05, `largest change of a limit after rescaling: ${d}`);
});
