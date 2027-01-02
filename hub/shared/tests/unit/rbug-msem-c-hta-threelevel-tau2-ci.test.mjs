// HTA/src/engine/advancedMeta.js threeLevel(): tau2BetweenCI and tau2WithinCI.
// Written as a failing test; green since the fields are computed as real profile-likelihood
// limits (see LANE_C.md). metaSEM 2.0 register classes M5
// (intervals for variance components) and M3 (dependence on the unit of the outcome).
// Run: node --test hub/shared/tests/unit/rbug-msem-c-hta-threelevel-tau2-ci.test.mjs
//
// Before the fix profileLikelihoodCI() was not a profile interval: it returned estimate -/+ 1.96 * se with
// se = sqrt(max(estimate, 1e-12) * 2 / (n - 1)). That se has the units of the SQUARE ROOT of
// a variance, so the interval changes shape with the unit of the outcome:
//   c = 1      between-study variance 0.0380, interval [0, 0.2585]
//   c = 30000  the same data in other units, divided by c^2: [0.037974, 0.037989]
//   c = 1e-5   divided by c^2: [0, 22053]
// The fields are in the object threeLevel() returns; no HTA screen prints them today.
//
// Reference (independent dense REML; profile limits by bisection on
// 2 * (ll_max - ll_profile) = 3.8415 with the other component re-maximised):
//   between-study variance 0.0379817, 95 % profile interval [0, 0.2108638]
//   within-study variance  0.0194626, 95 % profile interval [0, 0.1111064]
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { AdvancedMetaAnalysis } = require('../../../../HTA/src/engine/advancedMeta.js');

const D = [['A', 0.31, 0.14], ['A', 0.52, 0.17], ['A', 0.12, 0.21], ['B', -0.08, 0.11], ['B', 0.15, 0.19], ['C', 0.74, 0.25], ['C', 0.41, 0.13], ['C', 0.66, 0.16], ['C', 0.93, 0.3], ['D', 0.05, 0.09], ['E', 0.37, 0.22], ['E', -0.21, 0.18], ['F', 0.58, 0.12], ['F', 0.29, 0.15], ['G', 0.02, 0.2], ['G', 0.44, 0.24]];
const rows = (c) => D.map((r, i) => ({ study: r[0], effect_id: i, yi: r[1] * c, vi: (r[2] * c) ** 2 }));
const fit = (c) => new AdvancedMetaAnalysis({ method: 'REML' }).threeLevel(rows(c), { method: 'REML' });

test('HTA threeLevel: variance-component intervals scale with c^2 when the outcome is rescaled', () => {
  const base = fit(1);
  for (const c of [30000, 1e4, 1e6, 1e-5, 1e-6]) {
    const r = fit(c);
    for (const [name, ci, ci0] of [['between', r.tau2BetweenCI, base.tau2BetweenCI], ['within', r.tau2WithinCI, base.tau2WithinCI]]) {
      const up = ci[1] / c / c;
      assert.ok(Math.abs(up - ci0[1]) <= 1e-3 * ci0[1], `${name} upper limit at c=${c}: ${up} (after dividing by c^2) vs ${ci0[1]} at c=1`);
    }
  }
});

test('HTA threeLevel: variance-component intervals are close to the REML profile-likelihood limits', () => {
  const r = fit(1);
  assert.ok(Math.abs(r.tau2BetweenCI[1] - 0.2108638) <= 0.01, `between upper ${r.tau2BetweenCI[1]} vs 0.2108638`);
  assert.ok(Math.abs(r.tau2WithinCI[1] - 0.1111064) <= 0.01, `within upper ${r.tau2WithinCI[1]} vs 0.1111064`);
  assert.equal(r.tau2BetweenCI[0], 0); assert.equal(r.tau2WithinCI[0], 0);
});

// Added with the fix: two-sided limits on a set with strong heterogeneity (16 effects, 6
// studies). Reference from the same independent implementation: REML between
// [0.7501879, 11.2933042], within [0.1193137, 0.7337045]; ML between [0.6620438, 7.9411676].
test('HTA threeLevel: two-sided REML and ML profile limits equal the independent reference', () => {
  const S = [['a', 0.1, 0.05], ['a', 0.9, 0.06], ['a', 0.5, 0.05], ['b', 1.6, 0.07], ['b', 2.3, 0.05], ['b', 1.9, 0.06], ['c', -0.7, 0.05], ['c', -0.1, 0.06], ['c', -1.2, 0.07], ['d', 0.8, 0.05], ['d', 1.5, 0.06], ['e', 3.0, 0.05], ['e', 2.2, 0.06], ['e', 3.6, 0.07], ['f', -1.5, 0.05], ['f', -0.8, 0.06]];
  const data = S.map((r, i) => ({ study: r[0], effect_id: i, yi: r[1], vi: r[2] ** 2 }));
  const near = (got, want, what) => assert.ok(Math.abs(got - want) <= 1e-5 * want, `${what}: ${got} vs ${want}`);
  const r = new AdvancedMetaAnalysis({ method: 'REML' }).threeLevel(data, { method: 'REML' });
  near(r.tau2BetweenCI[0], 0.7501879351, 'REML between lower'); near(r.tau2BetweenCI[1], 11.2933042308, 'REML between upper');
  near(r.tau2WithinCI[0], 0.1193137465, 'REML within lower'); near(r.tau2WithinCI[1], 0.7337044950, 'REML within upper');
  const m = new AdvancedMetaAnalysis({ method: 'ML' }).threeLevel(data, { method: 'ML' });
  near(m.tau2BetweenCI[0], 0.6620437672, 'ML between lower'); near(m.tau2BetweenCI[1], 7.9411675751, 'ML between upper');
});

test('HTA threeLevel: one effect per study gives no within-study interval', () => {
  const r = new AdvancedMetaAnalysis({ method: 'REML' }).threeLevel(D.map((x, i) => ({ study: 's' + i, effect_id: i, yi: x[1], vi: x[2] ** 2 })), { method: 'REML' });
  assert.equal(r.tau2WithinCI, null);
  assert.ok(r.tau2BetweenCI[0] > 0 && r.tau2BetweenCI[1] > r.tau2Between);
});
