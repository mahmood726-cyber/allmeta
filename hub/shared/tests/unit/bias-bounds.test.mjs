// Cross-design interval under stated bias limits (shared/bias-bounds.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const B = require('../../../../shared/bias-bounds.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} got ${a}, expected ${b}`);
const rows = [['a', -0.35, 0.020, 'rct'], ['b', -0.28, 0.025, 'rct'], ['c', -0.41, 0.018, 'rct'], ['d', -0.55, 0.014, 'obs'], ['e', -0.60, 0.010, 'obs']].map(([label, yi, vi, design]) => ({ label, yi, vi, design }));

test('critical value: quantile of |N(m, 1)|', () => {
  near(B.foldedQuantile(0, 0.95), 1.959963984540054, 1e-9);
  near(B.foldedQuantile(8, 0.95), 8 + 1.6448536269514722, 1e-8);
});

// Zou and Ding (arXiv 2610.32183v2), Table 1; study rows from the authors' replication file (BAmeta 0.2.0, MIT licence).
const TAD = [[-8.4, 0.314984503668677], [-9, 0.43993703404964], [-9.8, 1.37708101190686], [-10.3, 1.09398543526249], [-10.6, 0.510222832388931], [-10.9, 0.939747155573491], [-11.8, 0.314984503668677], [-13.3, 0.797223175607705], [-13.6, 0.210857395017875], [-13.8, 0.287000343218774], [-14.6, 1.09398543526249], [-15.2, 0.10998425851241], [-15.5, 0.344270252976715], [-15.6, 0.510222832388931], [-16.6, 1.49943036457155]];
const PAT = [[-7.1, 4.92586303361202], [-9, 2.58300308896896], [-10, 2.83486053301809], [-10.7, 1.37708101190686], [-13.4, 4.81327559738334], [-13.8, 9.52828123597747], [-15, 3.28065471692934], [-15.4, 5.62872101700493]];
test('reproduces the published bias thresholds', () => {
  const t = B.published(TAD.map(([yi, vi]) => ({ yi, vi }))), p = B.published(PAT.map(([yi, vi]) => ({ yi, vi })));
  near(t.t, -80.944, 6e-4, 'TAD t'); near(t.maxB, 20.475, 6e-4, 'TAD max'); near(t.minB, 3.358, 6e-4, 'TAD min');
  near(p.t, -17.686, 6e-4, 'PAT t'); near(p.Q, 15.215, 6e-4, 'PAT Q'); near(p.maxB, 5.671, 6e-4, 'PAT max'); near(p.minB, 0.270, 6e-4, 'PAT min');
  near(p.optimistic[0], -12.806, 6e-4); near(p.optimistic[1], -9.727, 6e-4);
});

test('no bias allowed gives the common-effect pool', () => {
  const f = B.fit(rows, { boundObs: 0 }), sw = rows.reduce((s, r) => s + 1 / r.vi, 0);
  near(f.mu, rows.reduce((s, r) => s + r.yi / r.vi, 0) / sw, 1e-7);
  near(f.hi - f.lo, 2 * 1.959963984540054 / Math.sqrt(sw), 1e-9);
});
test('a very large limit gives the trials alone', () => {
  const f = B.fit(rows, { boundObs: 1e4 });
  near(f.shareObs, 0, 1e-4); near(f.lo, f.rctOnly.lo, 1e-4); near(f.hi, f.rctOnly.hi, 1e-4);
});
test('never longer than trials alone or than inverse-variance weights at the same limit; weights ignore the effects', () => {
  for (const b of [0.01, 0.05, 0.1, 0.2, 0.4, 1]) {
    const f = B.fit(rows, { boundObs: b }), g = B.fit(rows.map((r, i) => ({ ...r, yi: i * 3 - 5 })), { boundObs: b });
    assert.ok(f.hi - f.lo <= f.rctOnly.hi - f.rctOnly.lo + 1e-9);
    assert.ok(f.hi - f.lo <= f.ivWeights.hi - f.ivWeights.lo + 1e-9);
    assert.equal(f.shareObs, g.shareObs);
  }
});
test('coverage is 95% at the worst allowed bias and higher inside the limit (seeded)', () => {
  const rng = B.rng(41), n = 20000, hit = { at: 0, in: 0 };
  for (let i = 0; i < n; i++) for (const [k, d] of [['at', 0.2], ['in', 0.08]]) {
    const f = B.fit(rows.map((r) => ({ ...r, yi: (r.design === 'obs' ? d : 0) + Math.sqrt(r.vi) * rng.normal() })), { boundObs: 0.2, quick: true });
    if (f.lo <= 0 && f.hi >= 0) hit[k]++;
  }
  near(hit.at / n, 0.95, 0.005); assert.ok(hit.in / n > 0.955);
});
test('the model check rejects a limit the data contradict, and gives the smallest one they allow', () => {
  const far = rows.map((r) => ({ ...r, yi: r.design === 'obs' ? -1.2 : -0.3 }));
  const f = B.fit(far, { boundObs: 0.05 });
  assert.ok(f.compatP < 0.05); assert.ok(f.minBoundObs > 0.05);
  near(B.fit(far, { boundObs: f.minBoundObs }).compatP, 0.05, 1e-4);
  assert.equal(B.fit(rows, { boundObs: 0.2 }).minBoundObs, 0);
});
test('tipping limit: the interval reaches no effect there; none when the trials alone exclude it', () => {
  const weak = rows.map((r) => ({ ...r, yi: r.design === 'obs' ? -0.35 : -0.12 }));
  const f = B.fit(weak, { boundObs: 0.05 });
  assert.ok(f.tipping > 0 && isFinite(f.tipping));
  near(B.fit(weak, { boundObs: f.tipping }).hi, 0, 1e-6);
  assert.equal(B.fit(rows, { boundObs: 0.05 }).tipping, Infinity);
});
test('unusable input is refused', () => {
  assert.throws(() => B.fit(rows, { boundObs: -0.1 }), /limit/i);
  assert.throws(() => B.fit(rows, {}), /limit/i);
  assert.throws(() => B.fit(rows, { boundObs: 0.1, tau: -1 }), /SD/);
  assert.throws(() => B.fit([], { boundObs: 0.1 }), /stud/i);
});

test('matches an independent base R optimiser over all study weights', () => {
  const cases = JSON.parse(fs.readFileSync(new URL('./bias-bounds-r-validation.json', import.meta.url)));
  assert.equal(cases.length, 4);
  for (const c of cases) {
    const f = B.fit(c.yi.map((yi, i) => ({ yi, vi: c.vi[i], design: c.obs[i] ? 'obs' : 'rct' })), { boundRct: c.br[0], boundObs: c.bo[0], tau: c.tau[0] });
    near(f.half, c.half[0], 1e-8, 'half'); near(f.mu, c.mu[0], 1e-4, 'mu'); near(f.shareObs, c.share[0], 1e-4, 'share'); near(f.Q, c.Q[0], 1e-8, 'Q');
    // Exact when trials have no allowed bias; otherwise the page uses a larger noncentrality, so its p is never smaller.
    if (c.br[0] === 0) near(f.compatP, c.compatP[0], 1e-7, 'p'); else assert.ok(f.compatP >= c.compatP[0] - 1e-9);
  }
});
