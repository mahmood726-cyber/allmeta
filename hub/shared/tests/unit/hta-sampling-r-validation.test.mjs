// HTA Pro: quantile functions and samplers that the R comparison showed to be wrong, now fixed.
// Reference: stats::qbeta / qgamma / qlnorm / qunif (hta-psa-r-validation.R -> hta-psa-r-validation.json).
//   - PSAEngine.transformFromNormal (Gaussian-copula transform; gamma was returned on the wrong scale,
//     beta Newton iteration ran away for skewed shapes)
//   - CorrelatedPSAEngine._inverseCDF (beta upper tail, gamma with large shape)
//   - MicrosimulationEngine.sampleDistribution / randomBeta / betaInverseCDF (most parameterisations
//     were ignored; beta draws clamped to [0.001, 0.999] with the wrong spread)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');   // the page loads it before the engines
const H = loadHTA([...CORE, 'engine/markov.js', 'engine/psa.js', 'engine/microsimulation.js', 'engine/correlatedPSA.js'],
  ['PSAEngine', 'MicrosimulationEngine', 'CorrelatedPSAEngine'], { AlmTail });
const fx = readFixture('hta-psa-r-validation.json');
// agreement to 1e-9 relative, or 1e-300 absolute where R's quantile underflows towards 0
const ok = (x, r) => Math.abs(x - r) <= 1e-9 * Math.abs(r) + 1e-300;

test('PSAEngine.transformFromNormal equals R quantiles for every distribution', () => {
  const e = new H.PSAEngine({ seed: 1 });
  let n = 0;
  for (const q of fx.quant) q.z.forEach((z, i) => {
    const x = e.transformFromNormal(z, q.dist, 1); n++;
    assert.ok(ok(x, q.x[i]), `${JSON.stringify(q.dist)} z=${z}: page ${x}, R ${q.x[i]}`);
  });
  console.log('transformFromNormal:', n, 'quantiles');
});

test('CorrelatedPSAEngine inverse CDFs equal R quantiles (beta and gamma, shape/alpha form)', () => {
  const e = new H.CorrelatedPSAEngine({ seed: 1 });
  let n = 0;
  for (const q of fx.quant) {
    if (!(('alpha' in q.dist) || ('shape' in q.dist))) continue;
    q.z.forEach((z, i) => {
      const x = e._inverseCDF(q.dist, AlmTail.pnormUpper(-z)); n++;
      assert.ok(ok(x, q.x[i]), `${JSON.stringify(q.dist)} z=${z}: page ${x}, R ${q.x[i]}`);
    });
  }
  console.log('correlated PSA inverse CDF:', n, 'quantiles');
});

test('MicrosimulationEngine.betaInverseCDF equals qbeta', () => {
  const e = new H.MicrosimulationEngine({ seed: 1 });
  for (const q of fx.quant) {
    if (!('alpha' in q.dist)) continue;
    q.z.forEach((z, i) => {
      const x = e.betaInverseCDF(AlmTail.pnormUpper(-z), q.dist.alpha, q.dist.beta);
      assert.ok(ok(x, q.x[i]), `${JSON.stringify(q.dist)} z=${z}: page ${x}, R ${q.x[i]}`);
    });
  }
});

test('MicrosimulationEngine.sampleDistribution follows the entered distribution (R quantiles, means, MC bound)', () => {
  const N = 100000;
  let worst = 0;
  for (const s of fx.sampler) {
    const e = new H.MicrosimulationEngine({ seed: 20261215 });
    const xs = Float64Array.from({ length: N }, () => e.sampleDistribution(s.dist, 1));
    const mean = xs.reduce((a, b) => a + b, 0) / N;
    const zMean = Math.abs(mean - s.mean) / Math.sqrt(s.var / N);
    assert.ok(zMean < 4.5, `${JSON.stringify(s.dist)} mean ${mean} vs R ${s.mean} (z ${zMean})`);
    const sorted = xs.slice().sort();
    s.p.forEach((p, i) => {
      const q = s.q[i];
      if (s.dist.type === 'beta' && (q < 1e-12 || q > 1 - 1e-12)) return;
      let lo = 0, hi = N; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] <= q) lo = m + 1; else hi = m; }
      const z = Math.abs(lo / N - p) / Math.sqrt(p * (1 - p) / N);
      worst = Math.max(worst, z);
      assert.ok(z < 4.5, `${JSON.stringify(s.dist)} P(X <= ${q}) = ${lo / N}, R says ${p} (z ${z})`);
    });
  }
  console.log('microsimulation samplers:', fx.sampler.length, 'distributions, worst ecdf z', worst.toFixed(2));
});

test('unknown or missing distribution types still return the base value in the microsimulation', () => {
  const e = new H.MicrosimulationEngine({ seed: 1 });
  assert.equal(e.sampleDistribution({ type: 'unknown' }, 42), 42);
  assert.equal(e.sampleDistribution({}, 99), 99);
});
