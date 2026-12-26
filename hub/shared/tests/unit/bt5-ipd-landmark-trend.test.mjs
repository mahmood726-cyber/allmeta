// IPD-Meta-Pro, Beyond-R 24 "Landmark MA": landmark sets are nested, so an ordinary regression of the pooled values on time
// has no valid p-value and no verdict on a time-varying effect may rest on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../../../../IPD-Meta-Pro/', import.meta.url));
process.env.IPD_TEST_PAGE = process.env.IPD_TEST_PAGE || path.join(app, 'ipd-meta-pro.html');
const { page } = createRequire(import.meta.url)(path.join(app, 'tests', 'lane-harness.cjs'));
const p = page();

test('no p-value or verdict from a line through the pooled landmark values', () => {
  // very precise trials, hazard ratio 0.5 then 1 then 1.3: the effect plainly changes, and the old line said "No evidence" (p > 0.05)
  p.sandbox.__d = ['A', 'B', 'C'].map(study => ({ study, landmark_12: { hr: 0.5, se: 0.05 }, landmark_24: { hr: 1, se: 0.05 }, landmark_36: { hr: 1.3, se: 0.05 } }));
  const r = JSON.parse(p.run('JSON.stringify(BeyondR40.landmarkMetaAnalysis(__d, [12, 24, 36]))'));
  assert.equal(r.timeVaryingEffect.pValue, null);
  assert.doesNotMatch(r.timeVaryingEffect.interpretation, /evidence of/i);
  assert.match(r.timeVaryingEffect.interpretation, /not tested/i);
  // the pooled hazard ratios and the described slope stay: ln(1.3 / 0.5) / 24
  assert.ok(Math.abs(r.landmarkResults.landmark_12.pooledHR - 0.5) < 1e-9);
  assert.ok(Math.abs(r.timeVaryingEffect.slope - Math.log(2.6) / 24) < 1e-9);
});
