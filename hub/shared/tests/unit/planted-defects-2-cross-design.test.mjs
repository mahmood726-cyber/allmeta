import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../../../../shared/cross-design.js');

test('PD2 cross-design: dominant-weight power prior retains analytic two-study heterogeneity', () => {
  // Artificial fixture, not study data. For two studies and positive weights,
  // Q and both moment traces share w0*w1/(w0+w1), giving the formula below.
  const close = (a, b) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < 1e-6, `${a} vs ${b}`);
  for (const tiny of [1e-14, 1e-20]) for (const alpha of [0.25, 0.75]) {
    const rows = [{ yi: 0, vi: tiny, design: 'rct' }, { yi: 3, vi: 1, design: 'obs' }];
    const tau2 = (9 - tiny - 1) / 2;
    const w0 = 1 / (tiny + tau2), w1 = alpha / (1 + tau2);
    const mu = 3 * w1 / (w0 + w1), se = Math.sqrt(1 / (w0 + w1));
    for (const ordered of [rows, [...rows].reverse()]) {
      const f = C.fit_powerPrior(ordered, alpha);
      close(f.tau2, tau2); close(f.mu, mu); close(f.sePost, se);
      close(f.ci_lo, mu - 1.959963984540054 * se);
      close(f.ci_hi, mu + 1.959963984540054 * se);
    }
  }
});
