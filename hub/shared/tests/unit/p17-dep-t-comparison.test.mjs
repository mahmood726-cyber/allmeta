import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../../../../correlation-ma/dep-core.js');
const studies = [.1, .2, .15, .25].map((r, i) => ({ label: `e${i}`, r, n: 50 + 10 * i, study: i < 2 ? 'S1' : 'S2' }));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`);

test('independent comparison uses unscaled SE and Student t, matching exported metafor test=t', () => {
  const t = D.analyse(studies, { test: 't' });
  const z = D.analyse(studies, { test: 'z' });
  // Native R 4.6.0 / metafor 5.2.1: rma(atanh(r), 1/(n-3), method="REML", test="t").
  near(t.naive.se, 0.06350006);
  near(t.naive.r_lo, -0.01633928);
  near(t.naive.r_hi, 0.3694883);
  near(t.naive.se, z.naive.se);
  near(t.naive.mu, z.naive.mu);
  assert.ok(t.naive.r_lo < z.naive.r_lo && t.naive.r_hi > z.naive.r_hi);
  assert.match(D.rScript(studies, t), /rma\(yi, vi, data = dat, method = "REML", test = "t"\)/);
});
