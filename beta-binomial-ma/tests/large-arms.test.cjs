'use strict';
// Large arms. Every likelihood evaluation summed over all participants, so ten trials of 10,000 per arm froze the
// page for 4 to 10 s, 100,000 for over a minute, and absurd counts for ever. Long near-binomial sums now use a series.
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../../shared/beta-binomial-ma.js');

// Reference: the sums as defined, added one term at a time with compensation.
function total(m, f) { let s = 0, c = 0; for (let k = 0; k < m; k++) { const y = f(k) - c, t = s + y; c = t - s - y; s = t; } return s; }
test('every sum equals its term-by-term definition (1e-12 relative), on both sides of each switch', () => {
  let n = 0;
  for (const m of [64, 65, 66, 100, 257, 1000, 10007]) for (const a of [1, 0.5, 0.03, 1e-3, 1e-6])
    for (const x of [0, 1e-12, 1e-6, 1e-3, 0.05, 0.2, 0.45, 0.4999, 0.5, 0.5001, 1, 5, 1e3]) {
      const g = x * a / m, got = A._sumTerms(a, Math.log(a), g, m);
      const want = [k => Math.log(a + k * g), k => 1 / (a + k * g), k => k / (a + k * g), k => -1 / (a + k * g) ** 2,
        k => -k / (a + k * g) ** 2, k => -k * k / (a + k * g) ** 2].map(f => total(m, f));
      want.forEach((v, i) => { n++; assert.ok(Math.abs(got[i] - v) <= 1e-12 * Math.max(Math.abs(v), i ? 0 : m), `m ${m} a ${a} x ${x} term ${i}: ${got[i]} vs ${v}`); });
    }
  assert.equal(n, 7 * 5 * 13 * 6);
});
const trials = (N, het) => Array.from({ length: 10 }, (_, i) => ({ label: 'S' + i, events_T: Math.round(N * (0.02 + het * i)), n_T: N, events_C: Math.round(N * (0.03 - het * i)), n_C: N }));
for (const N of [1e4, 1e6]) for (const het of [0, 1e-3]) {
  test(`ten trials of ${N} per arm (${het ? 'heterogeneous' : 'homogeneous'}) fit within 3 s`, () => {
    const t = process.hrtime.bigint(), f = A.fit(trials(N, het)), ms = Number(process.hrtime.bigint() - t) / 1e6;
    assert.ok(f.ok); assert.ok(ms < 3000, ms + ' ms');
    // no overdispersion: the beta-binomial is the pooled binomial, whose log odds ratio has a closed form
    if (!het) assert.ok(Math.abs(f.theta - Math.log(0.02 / 0.98 / (0.03 / 0.97))) < 1e-9, f.theta);
  });
}
test('an arm beyond 10,000,000 is refused, by study, without a fit', () => {
  for (const big of [1e7 + 1, 1e200]) {
    const r = trials(100, 0); r[3].n_T = big;
    const f = A.fit(r); assert.equal(f.ok, false); assert.match(f.error, /^S3: n_T = .* larger than 10,000,000/);
  }
});
