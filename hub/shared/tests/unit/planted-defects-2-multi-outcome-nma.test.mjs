import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/multi-outcome-nma.js');

test('PD2 multi-outcome NMA: both confidence limits use SE, not inverse SE, for each outcome', () => {
  // Analytic equal-effect fixture: three independent repetitions, tau2=0.
  // Each outcome reduces to its mean and within-study SE / sqrt(3).
  const means = [0.4, -0.6], errors = [0.6, 0.3];
  const studies = Array.from({ length: 3 }, (_, i) => ({ id: `analytic-${i}`,
    contrasts: [{ trtA: 'A', trtB: 'B', outcomes: means.map((yi, k) => ({ yi, sei: errors[k] })) }] }));
  const f = M.fit(studies, ['A', 'B'], { K: 2 });
  assert.ok(f.ok, f.error);
  const close = (a, b) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < 1e-6, `${a} vs ${b}`);
  means.forEach((mean, k) => {
    const se = errors[k] / Math.sqrt(3), z = 1.959963984540054, e = f.effects[k].B;
    close(f.taus[k], 0); close(e.estimate, mean); close(e.se, se);
    close(e.ci_lo, mean - z * se); close(e.ci_hi, mean + z * se);
    assert.deepEqual(f.effects[k].A, { estimate: 0, se: 0, ci_lo: 0, ci_hi: 0 });
  });
});
