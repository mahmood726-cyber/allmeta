// HTA/src/engine/frontierMeta.js, EditorialStandards.smallStudyTests(): the Egger intercept had the standard error
// sqrt(MSE / k), which is the SE of a mean, not of a regression intercept. The right one is
// sqrt(MSE (1/k + xbar^2 / Sxx)) with x = 1/SE. The short form is always too small, so t is too large and p too small.
// Found while checking the related-package fault register, lane "sel" (bias tests); no R package does this.
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
globalThis.AlmTail = globalThis.AlmTail || require(fileURLToPath(new URL('shared/upper-tail.js', root)));
const F = require(fileURLToPath(new URL('HTA/src/engine/frontierMeta.js', root)));
const Egger = require(fileURLToPath(new URL('shared/egger.js', root)));
const egger = (y, se) => new F.EditorialStandards().smallStudyTests(y, se.map((s) => s * s)).egger;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: got ${a}, want ${b}`);

test('three studies worked by hand', () => {
  // y = 0.2, 0.5, 1.0 with SE 0.1, 0.2, 0.4: z = y/se = 2, 2.5, 2.5 on x = 1/se = 10, 5, 2.5.
  // xbar = 35/6, Sxx = 175/6, Sxz = -25/12, slope = -1/14, intercept = 7/3 + (1/14)(35/6) = 11/4.
  // RSS = 1/56 on 1 df; SE(intercept) = sqrt((1/56)(1/3 + (35/6)^2 / (175/6))) = sqrt(3/112) = 0.16366.
  // (The short form gives sqrt((1/56)/3) = 0.07715.) Two-sided p on 1 df = 1 - 2 atan(t) / pi.
  const e = egger([0.2, 0.5, 1.0], [0.1, 0.2, 0.4]), t = 2.75 / Math.sqrt(3 / 112);
  near(e.intercept, 2.75, 1e-12, 'intercept');
  near(e.se, Math.sqrt(3 / 112), 1e-10, 'SE of the intercept');
  near(e.t, t, 1e-10, 't');
  near(e.pValue, 1 - 2 * Math.atan(t) / Math.PI, 1e-8, 'p');
});

test('BCG trials: same answer as the hub Egger test, and not "significant"', () => {
  const y = [0.8893, 1.5854, 1.3481, 1.4416, 0.2175, 0.7861, 1.6209, -0.0120, 0.4694, 1.3713, 0.3394, -0.4459, 0.0173];
  const se = [0.3256, 0.1946, 0.4154, 0.0200, 0.0512, 0.0069, 0.2230, 0.0040, 0.0564, 0.0730, 0.0124, 0.5325, 0.0714].map(Math.sqrt);
  const e = egger(y, se), ref = Egger.eggerTest(y.map((v, i) => ({ y: v, se: se[i] })));
  near(e.intercept, ref.intercept, 1e-10, 'intercept'); near(e.se, ref.se, 1e-10, 'SE'); near(e.pValue, ref.p, 1e-8, 'p');
  assert.ok(e.pValue > 0.1 && e.significant === false, `p = ${e.pValue}: the page's own rule (p < 0.1) must not flag these trials`);
  // unit of the effects does not matter
  const s = egger(y.map((v) => v * 1e3), se.map((v) => v * 1e3)); near(s.t, e.t, 1e-9, 't x1000'); near(s.pValue, e.pValue, 1e-9, 'p x1000');
});
