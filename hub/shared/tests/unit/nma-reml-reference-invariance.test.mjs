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
// Four-arm network checked against netmeta 3.9.0 (patched: ginv for BigDataStatMeth) and 3.6.1 on pc2, 31 Dec 2026.
const arm = { A: 0, B: -0.6, C: 0.3, D: 0.5 }, av = { A: .03, B: .035, C: .04, D: .045 }, T4 = ['A', 'B', 'C', 'D'], r4 = (x, d) => Number(x.toFixed(d));
const s1 = []; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) s1.push({ study: 's1', t1: T4[i], t2: T4[j], est: r4(arm[T4[j]] - arm[T4[i]], 4), se: r4(Math.sqrt(av[T4[i]] + av[T4[j]]), 6) });
const two = [['s2', 'A', 'B', -0.9, .12], ['s3', 'A', 'C', -0.2, .15], ['s4', 'B', 'C', 0.5, .14], ['s5', 'A', 'D', 0.6, .18], ['s6', 'C', 'D', -0.3, .16], ['s7', 'B', 'D', 0.8, .17], ['s8', 'A', 'B', 0.1, .13]].map((r) => ({ study: r[0], t1: r[1], t2: r[2], est: r[3], se: r[4] }));
test('four-arm network: full multi-arm covariance = netmeta 3.9.0 (all references); "as netmeta" mode = netmeta 3.6.1 (varies with reference)', () => {
  const f = (rs, method, likelihood, ref) => m.fit(rs, { ref, model: 're', method, likelihood }).tau2, net = s1.concat(two);
  for (const ref of T4) { assert.ok(Math.abs(f(net, 'REML', 'exact', ref) - 0.138775) < 5e-7); assert.ok(Math.abs(f(net, 'ML', 'exact', ref) - 0.092582) < 5e-7); }
  const old = { REML: [0.138817, 0.145261, 0.140912, 0.144101], ML: [0.091783, 0.096869, 0.093051, 0.095345] };
  for (const method of ['REML', 'ML']) T4.forEach((ref, i) => assert.ok(Math.abs(f(net, method, 'netmeta', ref) - old[method][i]) < 5e-7, method + ref));
  for (const ref of T4) for (const lk of ['exact', 'netmeta']) { assert.ok(Math.abs(f(two, 'REML', lk, ref) - 0.212808) < 5e-7); assert.ok(Math.abs(f(two, 'ML', lk, ref) - 0.114226) < 5e-7); }
});
