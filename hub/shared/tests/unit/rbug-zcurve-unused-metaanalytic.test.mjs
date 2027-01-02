// metaAnalyticZCurve (Pairwise Pro, TruthCert1): defined and exported, called by nothing on the pages. It fits no z-curve,
// but returned power at the mean significant z as the "expected discovery rate", mean observed power as "expected
// replicability", and a file drawer ratio and a publication bias verdict built on them.
// Expected mean observed power: R, z <- c(2,2.2,2.5,3,7,2.1); mean(pnorm(z - 1.96)) -> 0.7037816
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = f => readFileSync(new URL('../../../../' + f, import.meta.url), 'utf8');
const pnorm = x => { // Simpson's rule, independent of the pages' own pnorm
  if (x < -9) return 0; if (x > 9) return 1;
  let s = 0; const n = 4000, h = (x + 9) / n;
  for (let i = 0; i <= n; i++) { const t = -9 + i * h; s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * Math.exp(-t * t / 2); }
  return s * h / 3 / Math.sqrt(2 * Math.PI);
};
const V = 'TruthCert-PairwisePro-v1.0-';
for (const file of ['Pairwiseai/app.js', 'Pairwiseai/app.min.js', ...['bundle', 'dist', 'min'].map(b => `Pairwiseai/${V}${b}.html`), 'Truthcert1/app.min.js']) {
  test(`${file}: metaAnalyticZCurve gives no replication, discovery or file drawer estimate`, () => {
    const s = read(file), i = s.indexOf('function metaAnalyticZCurve('), j = s.indexOf('function multiverseMetaAnalysis(', i);
    assert.ok(i > 0 && j > i);
    const ctx = { pnorm, AlmTail: { pnormUpper: x => pnorm(-x) } };
    vm.runInNewContext(s.slice(i, j) + ';this.f=metaAnalyticZCurve', ctx);
    const z = [2, 2.2, 2.5, 3, 7, 0.5, 1, -2.1], r = ctx.f(z, z.map(() => 1));
    assert.equal(r.nSignificant, 6);
    assert.equal(r.observedDiscoveryRate, 0.75);
    assert.ok(Math.abs(r.meanObservedPower - 0.7037816) < 1e-6, String(r.meanObservedPower));
    for (const k of ['expectedDiscoveryRate', 'expectedReplicability', 'fileDrawerRatio']) assert.equal(r[k], null, k);
    assert.match(r.interpretation, /^Not available: no z-curve is fitted/);
    assert.equal(ctx.f([0.1, 0.2], [1, 1]).meanObservedPower, null);
    // still not called anywhere: the definition and the export are the only uses
    assert.equal((s.match(/metaAnalyticZCurve\(/g) || []).length, 1);
  });
}
