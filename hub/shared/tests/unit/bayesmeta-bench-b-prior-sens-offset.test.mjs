// bma-tau-priors "Live prior sensitivity" panel (shared/prior-sensitivity.js): effects far from zero.
//
// Fault class: bayesmeta 3.5 ess() and summary.bmr() integrate from -Inf to Inf and miss the posterior when the
// estimates sit far from zero (reproduced on CRAN bayesmeta 3.5: effects near 200 give mean 0 and SD 0 from
// summary.bmr). The panel has no such integral, but it formed the log-weights from sum(w y^2) - m^2 P and the
// SD from E[mu^2] - E[mu]^2, both differences of numbers of size effect^2 / SE^2. With every effect shifted by
// 1e6 (SE about 0.1) the posterior SD came out 0.0988 for 0.1084 and at 1e8 it was 1.41.
// A posterior under a flat effect prior (or a normal prior shifted by the same amount) is shift-equivariant:
// the mean and the limits move by the shift, the SD and the mean of tau do not change.
// Truth: the unshifted fit, which benchmark/beyond-r/prior-sensitivity/reference.json checks against base R.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PS = require('../../../../shared/prior-sensitivity.js');

const y = [0.42, 0.18, 0.55, 0.30, 0.12], v = [0.01, 0.0196, 0.04, 0.0081, 0.0049];
const PRIORS = [['halfNormal', 0.5], ['halfCauchy', 0.5], ['uniform', 2]];

for (const shift of [200, 1e4, 1e6, 1e8]) {
  test(`prior-sensitivity: every effect + ${shift} moves the mean and the limits by ${shift} and leaves the SD alone`, () => {
    // inputs near 1e8 are themselves rounded to about 1.5e-8, hence the absolute tolerance
    const tol = Math.max(1e-9, 4e-16 * shift * 50);
    for (const [family, scale] of PRIORS) for (const mu of [null, { m0: 0.1, sd: 1 }]) {
      const base = PS.fit(y, v, { family, scale, mu });
      const f = PS.fit(y.map((a) => a + shift), v, { family, scale, mu: mu && { m0: mu.m0 + shift, sd: mu.sd } });
      assert.equal(f.ok, true);
      const what = `${family}(${scale}), ${mu ? 'normal' : 'flat'} effect prior`;
      assert.ok(Math.abs(f.mean - shift - base.mean) <= tol, `${what}: mean ${f.mean - shift} for ${base.mean}`);
      assert.ok(Math.abs(f.sd - base.sd) <= tol, `${what}: SD ${f.sd} for ${base.sd}`);
      assert.ok(Math.abs(f.lo - shift - base.lo) <= tol, `${what}: 2.5% ${f.lo - shift} for ${base.lo}`);
      assert.ok(Math.abs(f.hi - shift - base.hi) <= tol, `${what}: 97.5% ${f.hi - shift} for ${base.hi}`);
      assert.ok(Math.abs(f.tauMean - base.tauMean) <= tol, `${what}: mean of tau ${f.tauMean} for ${base.tauMean}`);
    }
  });
}

test('prior-sensitivity: the unshifted example is unchanged (pinned to the base-R quadrature value)', () => {
  // independent Gauss-Legendre quadrature in base R (webR, R 4.5.1), half-normal(0.5), flat effect prior
  const f = PS.fit(y, v, { family: 'halfNormal', scale: 0.5, mu: null });
  assert.ok(Math.abs(f.mean - 0.28516490904264) < 1e-9);
  assert.ok(Math.abs(f.sd - 0.1083822665111) < 1e-9);
});
