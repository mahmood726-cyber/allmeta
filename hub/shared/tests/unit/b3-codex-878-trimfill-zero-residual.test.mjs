// Codex review of #878 (second round): identical effects with unequal SEs. The weighted mean of five 1s comes out as
// 0.9999999999999999, so every TE - TEsum was +1.1e-16 and counted as a positive rank: k0 = 3 in the meta column.
// R 4.6.0, meta 8.5-0:
//   m <- metagen(c(1, 1, 1, 1, 1), c(.1, .2, .3, .4, .1), method.tau = "DL")   (and "REML")
//   tf <- trimfill(m, left = TRUE, ma.common = TRUE)
//   tf$k0 0; tf$TE.random 1; tf$seTE.random 0.064234527308662706; tf$tau2 0   (also left = FALSE)
//   type = "R": tf$k0 4; tf$TE.random 1; tf$seTE.random 0.050983114639450489 (all distances 0, so min(r.star) = 0)
// (metafor 5.2-1 trimfill(rma(yi, vi, method = "DL"), side = "left") itself gives k0 = 3 here; the metafor column
// follows metafor and is not changed.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const T = require('../../../../pubbias-tests/trimfill-options.js');

test('identical effects: distances within rounding of zero have no sign (meta k0 = 0)', () => {
  const vi = [0.1, 0.2, 0.3, 0.4, 0.1].map((s) => s * s);
  for (const methodTau of ['DL', 'REML']) for (const left of [true, false]) {
    const r = T.metaTrimfill([1, 1, 1, 1, 1], vi, { type: 'L', left, maCommon: true, methodTau });
    assert.equal(r.k0, 0, methodTau);
    assert.equal(r.kAll, 5);
    assert.ok(Math.abs(r.random.est - 1) < 1e-12, methodTau + ' est ' + r.random.est);
    assert.ok(Math.abs(r.random.se - 0.064234527308662706) < 1e-12, methodTau + ' se ' + r.random.se);
    assert.equal(r.tau2, 0);
    const rr = T.metaTrimfill([1, 1, 1, 1, 1], vi, { type: 'R', left, maCommon: true, methodTau });
    assert.equal(rr.k0, 4, methodTau + ' R0');
    assert.ok(Math.abs(rr.random.se - 0.050983114639450489) < 1e-12, methodTau + ' R0 se ' + rr.random.se);
  }
});
