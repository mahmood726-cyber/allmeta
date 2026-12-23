// Codex review of #878 (meta 8.3-0 trimfill, R 4.5.1 webR).
// 1. trimfill(metagen(c(1.1, 1.2, 0.9), c(.1, .3, .1), method.tau = "DL"), left = TRUE, ma.common = FALSE):
//    k0 1, TE.random 1, TE.common 1. At the second step TE.sum is 1 in exact arithmetic, so |1.1 - 1| and |0.9 - 1|
//    tie; R's TE.sum is 1.0000000000000002 and its rounding decides the ranks. The panel's mean rounded the other
//    way (k0 2, estimate 0.9). Distances within rounding error now rank as ties, which gives R's k0 = 1.
// 2. trimfill(metagen(c(.1, .2, .5, .7, .9), rep(.2, 5), method.tau = "REML"), left = TRUE / FALSE): k0 0,
//    TE.random 0.48. The panel refused (Egger's regression is singular with equal SEs) although a side was chosen;
//    with no side chosen meta stops ("not feasible as all studies have the same precision"), and so does the panel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const T = require('../../../../pubbias-tests/trimfill-options.js');

test('tied distances: k0 and estimates as meta', () => {
  const r = T.metaTrimfill([1.1, 1.2, 0.9], [0.1, 0.3, 0.1].map((s) => s * s), { type: 'L', left: true, maCommon: false, methodTau: 'DL' });
  assert.equal(r.k0, 1);
  assert.ok(Math.abs(r.random.est - 1) < 1e-9, 'random ' + r.random.est);
  assert.ok(Math.abs(r.common.est - 1) < 1e-9, 'common ' + r.common.est);
});

test('equal SEs with a side chosen: computed as meta; with no side: refused as meta', () => {
  const yi = [0.1, 0.2, 0.5, 0.7, 0.9], vi = yi.map(() => 0.2 * 0.2);
  for (const left of [true, false]) {
    const r = T.metaTrimfill(yi, vi, { type: 'L', left, methodTau: 'REML' });
    assert.equal(r.k0, 0);
    assert.ok(Math.abs(r.random.est - 0.48) < 1e-9);
    assert.equal(r.egger, null);
  }
  assert.throws(() => T.metaTrimfill(yi, vi, { type: 'L', methodTau: 'REML' }), /same precision/);
});
