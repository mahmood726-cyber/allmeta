// Synthetic numerical stress fixture from the PR #1004 adversarial review; no clinical records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/surrogate-bivariate.js');
// Six-column page format: label, surrogate effect, final effect, SE(final), SE(surrogate), rho.
const pairs = [
  [1.5426, 0.5203, 0.1, 2.3393, -0.6077],
  [-0.1256, 1.4758, 0.0498, 3.1533, 0.1392],
  [0.6804, 0.1286, 4.3003, 0.2806, -0.9016],
  [0.7738, -1.3689, 0.0015, 4.8756, 0.3694],
  [1.5688, -0.1787, 0.0011, 0.0823, 0.733],
  [-1.4152, 0.7904, 0.0021, 0.0511, 0.1577],
  [0.0238, -1.27, 0.1116, 2.5071, -0.9583],
].map(([s, f, seF, seS, rho], i) => ({ label: 'T' + i, s, f, seS, seF, rho }));
const swapped = pairs.map(p => ({ ...p, s: p.f, f: p.s, seS: p.seF, seF: p.seS }));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`);

for (const ci of [true, false]) test(`REML recovers the interior mode in either outcome order (ci=${ci})`, () => {
  const a = B.fit({ pairs, ci }), b = B.fit({ pairs: swapped, ci });
  assert.equal(a.ok, true); assert.equal(b.ok, true);
  // Independent matrix-likelihood R optimisation supplied in the review.
  near(a.logLik, -23.796345840249);
  near(a.r2, 0.4534069741447686);
  near(a.logLik, b.logLik); near(a.r2, b.r2);
  near(a.psi.ss, b.psi.ff); near(a.psi.ff, b.psi.ss); near(a.psi.sf, b.psi.sf);
  near(a.mu.s, b.mu.f); near(a.mu.f, b.mu.s);
  assert.equal(a.boundary, null);
  assert.ok(a.gradNorm < 1e-6);
  if (ci) {
    near(a.ci.rho[0], b.ci.rho[0]); near(a.ci.rho[1], b.ci.rho[1]);
    near(a.ci.rho[1], 0.6887803649296983);
    const D = B._prep(pairs);
    const nll = -a.logLik - (D.k - 1) * Math.log(D.cs * D.cf);
    near(2 * (B._profile(D, true, a.ci.rho[1]).f - nll), 3.841458820694124);
    assert.deepEqual(a.ci.r2, b.ci.r2);
  } else assert.equal(a.ci, null);
});

test('REML full fit is at least as good as the interior profile solution', () => {
  const a = B.fit({ pairs });
  const D = B._prep(pairs), profile = B._profile(D, true, -0.673355);
  const profileLogLik = -profile.f - (D.k - 1) * Math.log(D.cs * D.cf);
  assert.ok(a.logLik >= profileLogLik - 1e-6, `${a.logLik} below profile ${profileLogLik}`);
});
