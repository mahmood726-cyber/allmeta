// Pairwise Pro, z-curve card: mean observed power was printed as the "Expected Replication Rate" and one minus it as the
// "Max False Discovery Rate". Neither is a z-curve estimate. Expected numbers come from R (see the comments).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../Pairwiseai/', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
const builds = ['app.js', 'app.min.js', 'TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html',
  'TruthCert-PairwisePro-v1.0-min.html'];
const R_QNORM975 = 1.959963984540054;

// Numerical integral of the normal density: independent of the page's own pnorm.
const pnorm = x => {
  if (x < -9) return 0;
  if (x > 9) return 1;
  let s = 0; const n = 4000, h = (x + 9) / n;
  for (let i = 0; i <= n; i++) { const t = -9 + i * h; s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * Math.exp(-t * t / 2); }
  return s * h / 3 / Math.sqrt(2 * Math.PI);
};

function engine(file) {
  const s = read(file), i = s.indexOf('function zCurveAnalysis(e)'), j = s.indexOf('function renderZCurvePlot(e');
  assert.ok(i > 0 && j > i, file);
  const ctx = { pnorm, AlmTail: { pnormUpper: x => pnorm(-x) }, qnorm: () => R_QNORM975, dnorm: x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) };
  vm.runInNewContext(s.slice(i, j) + ';this.f=zCurveAnalysis', ctx);
  return ctx.f;
}

for (const file of builds) {
  test(`${file}: describes the z-values and gives no replication or false discovery rate`, () => {
    const f = engine(file);
    const r = f([2, 2.2, 2.5, 3, 7, 0.5, 1, -2.1].map(z => ({ yi: z, sei: 1 })));
    // R: z <- c(2,2.2,2.5,3,7,2.1); mean(pnorm(z-qnorm(.975)) + pnorm(-qnorm(.975)-z))  -> 0.7038059
    assert.ok(Math.abs(r.meanObservedPower - 0.7038059) < 1e-6, String(r.meanObservedPower));
    assert.equal(r.observedDiscoveryRate, 6 / 8);
    assert.equal(r.expectedReplicationRate, undefined);
    assert.equal(r.maxFDR, undefined);
    // z = 7 used to be missing from every bar
    assert.equal(r.bins.reduce((a, b) => a + b.count, 0), 6);
    const s = read(file);
    assert.doesNotMatch(s, /Expected Replication Rate:<\/strong> \$\{/);
    assert.doesNotMatch(s, /Max False Discovery Rate:<\/strong> \$\{/);
    assert.match(s, /Expected replication rate and false discovery rate: not available/);
  });

  test(`${file}: z of 1.9598 is not significant and 1.95997 is (two-sided 5%, unrounded cut)`, () => {
    const f = engine(file);
    const base = [3, 3, 3, 3];
    assert.equal(f([...base, 1.9598].map(z => ({ yi: z, sei: 1 }))).ok, false);
    assert.equal(f([...base, 1.95997].map(z => ({ yi: z, sei: 1 }))).nSignificant, 5);
  });
}
test('cards do not announce a replication rate', () => {
  for (const f of ['bundle', 'dist', 'min', 'fast']) assert.doesNotMatch(read(`TruthCert-PairwisePro-v1.0-${f}.html`), /Expected replication rate \(Brunner/);
});
