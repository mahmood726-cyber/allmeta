// netmeta 3.9-0 (23 Nov 2026) made REML/ML tau2 invariant to the reference treatment (netmeta issue 39). Our "full multi-arm covariance"
// likelihood already is; the "as netmeta from estimates and SEs" mode copies the older behaviour and is NOT (disclosed on the nma page).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const m = createRequire(import.meta.url)('../../../../shared/nma-multiarm-v1.js');
const rows = [
  { study: 's1', t1: 'A', t2: 'B', est: -0.5, se: 0.2 }, { study: 's1', t1: 'A', t2: 'C', est: -0.2, se: 0.25 }, { study: 's1', t1: 'B', t2: 'C', est: 0.3, se: 0.3 },
  { study: 's2', t1: 'A', t2: 'B', est: -0.1, se: 0.15 }, { study: 's3', t1: 'B', t2: 'C', est: 0.6, se: 0.2 }, { study: 's4', t1: 'A', t2: 'C', est: 0.4, se: 0.18 },
  { study: 's5', t1: 'A', t2: 'B', est: -0.8, se: 0.3 }, { study: 's5', t1: 'A', t2: 'C', est: 0.1, se: 0.3 }, { study: 's5', t1: 'B', t2: 'C', est: 0.9, se: 0.35 }];
const tau = (method, likelihood, ref) => m.fit(rows, { ref, model: 're', method, likelihood }).tau2;
for (const method of ['REML', 'ML']) {
  test(`${method} with the full multi-arm covariance does not depend on the reference treatment`, () => {
    const t = ['A', 'B', 'C'].map((r) => tau(method, 'exact', r));
    assert.ok(Math.abs(t[0] - t[1]) < 1e-8 && Math.abs(t[0] - t[2]) < 1e-8, t.join(' '));
  });
  test(`${method} "as netmeta" mode (netmeta before 3.9-0) does depend on it when a study has three arms; the page says so`, () => {
    const t = ['A', 'B', 'C'].map((r) => tau(method, 'netmeta', r));
    assert.ok(Math.abs(t[0] - t[1]) > 1e-3, t.join(' '));
  });
}
