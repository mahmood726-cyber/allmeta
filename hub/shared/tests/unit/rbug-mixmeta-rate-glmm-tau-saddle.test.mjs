// mixmeta 1.2.2 bug-bench, fault class A (a fit reported as converged that is not at the maximum).
// shared/rate-glmm.js ran one Newton climb for the between-study SD. The likelihood is even in that SD,
// so SD = 0 is always a stationary point; when the studies disagree it is a saddle, and the climb could
// stop there and report tau2 = 0 as converged. It could also stop at an interior stationary point that
// lies below the tau2 = 0 value. The reference values are metafor 4.x rma.glmm(measure="IRR") run in
// webR, and a profile of the same likelihood over a grid of tau2 values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const RG = require('../../../../shared/rate-glmm.js');

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, what + ': ' + a + ' vs ' + b);

test('UM.FS, 2 studies that disagree: tau2 is not reported as 0 (metafor: tau2 0.7652, estimate 0.1977, SE 0.6729)', () => {
  const r = RG.ratio([9, 30], [413, 400], [19, 10], [398, 420], { model: 'UM.FS' });
  assert.equal(r.converged, true);
  near(r.tau2, 0.7652, 2e-3, 'tau2');
  near(r.estimate, 0.1977, 2e-3, 'estimate');
  near(r.se, 0.6729, 2e-3, 'SE');
  assert.ok(r.logLik > -12.16, 'logLik ' + r.logLik + ' (the tau2 = 0 saddle has -16.06385)');
});

test('UM.FS, 3 studies that disagree: tau2 is not reported as 0 (metafor: tau2 1.2232, estimate 0.5152, SE 0.6679)', () => {
  const r = RG.ratio([6, 27, 80], [431, 313, 337], [20, 21, 20], [460, 539, 475], { model: 'UM.FS' });
  assert.equal(r.converged, true);
  near(r.tau2, 1.2232, 2e-3, 'tau2');
  near(r.estimate, 0.5152, 2e-3, 'estimate');
  near(r.se, 0.6679, 2e-3, 'SE');
  assert.ok(r.logLik > -20.56, 'logLik ' + r.logLik + ' (the tau2 = 0 saddle has -33.165)');
});

test('UM.FS: an interior stationary point below the tau2 = 0 value is not reported', () => {
  // profile of the same likelihood: tau2 = 0 gives -13.63838, the interior point (tau2 0.025) gives -13.66157
  const r = RG.ratio([48, 237], [564, 559], [19, 24], [574, 304], { model: 'UM.FS' });
  assert.ok(r.logLik >= -13.63838 - 1e-5, 'logLik ' + r.logLik);
  assert.ok(r.tau2 < 1e-8, 'tau2 ' + r.tau2);
  // tau2 = 0 gives -12.89473; the interior point (tau2 0.157, which metafor also reports) is 0.041 lower
  const s = RG.ratio([113, 3], [1338, 372], [105, 13], [1633, 546], { model: 'UM.FS' });
  assert.ok(s.logLik >= -12.89473 - 1e-5, 'logLik ' + s.logLik);
  assert.ok(s.tau2 < 1e-8, 'tau2 ' + s.tau2);
});

test('CM.EL: same data, interior stationary point below the tau2 = 0 value is not reported', () => {
  const s = RG.ratio([113, 3], [1338, 372], [105, 13], [1633, 546], { model: 'CM.EL' });
  assert.ok(s.logLik >= -6.97272 - 1e-5, 'logLik ' + s.logLik);
});

test('CM.EL on the disagreeing studies still matches metafor (tau2 0.8317)', () => {
  const r = RG.ratio([9, 30], [413, 400], [19, 10], [398, 420], { model: 'CM.EL' });
  near(r.tau2, 0.8317, 1e-3, 'tau2');
});

test('page example (6 studies): every number is exactly what it was before', () => {
  const D = [[9, 8, 3, 3, 4, 13], [413, 263, 487, 2000, 1500, 900], [19, 19, 13, 6, 9, 20], [398, 245, 435, 1900, 1400, 950]];
  const f = RG.ratio(...D, { model: 'UM.FS' });
  assert.equal(f.estimate, -0.8004422724802857); assert.equal(f.se, 0.1914510295527298); assert.equal(f.logLik, -25.70986580436395); assert.equal(f.tau2, 5.722734682611033e-26);
  const c = RG.ratio(...D, { model: 'CM.EL' });
  assert.equal(c.estimate, -0.800442272467986); assert.equal(c.se, 0.191451030028675); assert.equal(c.logLik, -11.337119177587946);
  const s = RG.single(D[0], D[1], {});
  assert.equal(s.estimate, -4.861836802306515); assert.equal(s.se, 0.45311731463903326); assert.equal(s.tau2, 1.0343699866938998); assert.equal(s.logLik, -19.659857450547356);
});
