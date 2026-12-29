import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/multi-outcome-nma.js');

test('PD2 multi-outcome NMA: dominant-weight contrasts retain analytic heterogeneity and GLS uncertainty', () => {
  // Artificial two-study, one-outcome network. DL reduces algebraically to
  // tau2 = max(0, ((y1-y0)^2 - v0 - v1)/2), without trace subtraction or cutoff.
  const close = (a, b) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < 1e-6, `${a} vs ${b}`);
  for (const tiny of [1e-14, 1e-20]) {
    const studies = [tiny, 1].map((vi, i) => ({ id: `analytic-${i}`,
      contrasts: [{ trtA: 'A', trtB: 'B', outcomes: [{ yi: 3 * i, sei: Math.sqrt(vi) }] }] }));
    const tau2 = (9 - tiny - 1) / 2;
    const w0 = 1 / (tiny + tau2), w1 = 1 / (1 + tau2);
    const mu = 3 * w1 / (w0 + w1), se = Math.sqrt(1 / (w0 + w1));
    for (const ordered of [studies, [...studies].reverse()]) {
      const f = M.fit(ordered, ['A', 'B'], { K: 1 });
      assert.ok(f.ok, f.error); assert.deepEqual(f.tauEstimable, [true]);
      close(f.taus[0] ** 2, tau2); close(f.Sigma_RE_outcomes[0][0], tau2);
      const e = f.effects[0].B;
      close(e.estimate, mu); close(e.se, se);
      close(e.ci_lo, mu - 1.959963984540054 * se);
      close(e.ci_hi, mu + 1.959963984540054 * se);
    }
  }
});
