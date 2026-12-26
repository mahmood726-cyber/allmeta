'use strict';
// nma-survival-nph against R on random survival networks.
//
// The reference (tests/random-networks-reference.R, run in WebR 4.5.1) fits 6 random networks with 3-6 treatments,
// 4-10 studies and 2-3 follow-up intervals. Every network has three-arm studies, arms with zero events and arms
// whose rate is 50-fold lower. Each is fitted with the 0.5 correction added to every arm and only to
// study-intervals with a zero count, under the common-effect model and the DerSimonian-Laird, REML and ML
// random-effects models.
//   common effect and DerSimonian-Laird   netmeta 3.4-0 on meta::pairwise(sm = "IRR")
//   REML and ML                           metafor 4.8-0 rma.mv, full multi-arm covariance, compound symmetry rho 0.5
//   pool across intervals                 metafor rma(method = "FE") of the interval estimates
// Tolerance: 1e-9 relative for the closed-form estimators (observed 3e-14), 1e-6 for the iterated ones. The largest
// iterated difference is 9.8e-7 in one REML tau2 (n04, interval 1): there the root of the REML score, found
// independently by bisection, is 2.30531185; the page gives 2.30531191 and rma.mv 2.30531416, so the page is the
// closer of the two. All other iterated values agree to 5e-8.
// One ML fit (n05, interval 1, correction only0) has two likelihood maxima: tau2 = 0 (log-likelihood -4.43) and
// tau2 = 0.70 (-5.68). rma.mv's optimiser stops at the lower one; the page reports the higher one, tau2 = 0. The
// reference therefore takes the higher of rma.mv's optimum and its fit with tau2 fixed at 0, and keeps the
// optimiser's own value as tau2_optimizer. The test below pins that this case exists.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ROOT = path.join(__dirname, '..', '..');
require(path.join(ROOT, 'shared', 'nma-multiarm-v1.js'));
const N = require(path.join(ROOT, 'shared', 'nma-survival-nph.js'));
const ref = require('./fixtures/random-networks-reference.json');

const rel = (got, want) => Math.abs(got - want) / Math.max(1, Math.abs(want));
function close(got, want, tol, what) {
  assert.ok(Number.isFinite(got), what + ': page gives ' + got);
  assert.ok(Number.isFinite(want), what + ': reference is ' + want);
  assert.ok(rel(got, want) <= tol, what + ': page ' + got + ' vs R ' + want + ' (difference ' + rel(got, want).toExponential(2) + ')');
}

test('reference covers what it claims', () => {
  assert.equal(ref.cases.length, 6);
  let fits = 0, multi = 0, zero = 0;
  for (const c of ref.cases) {
    if (c.events.some(e => e === 0)) zero++;
    assert.deepEqual(c.fits.map(f => f.ccTo + '/' + f.method), ['all/DL', 'all/REML', 'all/ML', 'only0/DL', 'only0/REML', 'only0/ML']);
    for (const f of c.fits) for (const iv of f.intervals) { assert.equal(iv.ok, true, c.id + ' R fitted interval ' + iv.interval); fits++; if (iv.n_multiarm > 0) multi++; }
  }
  assert.ok(fits >= 90, 'interval fits: ' + fits);
  assert.ok(multi >= 60, 'interval fits with multi-arm studies: ' + multi);
  assert.ok(zero >= 3, 'networks with a zero-event arm: ' + zero);
  const two = ref.cases.find(c => c.id === 'n05').fits.find(f => f.ccTo === 'only0' && f.method === 'ML').intervals[0];
  assert.equal(two.tau2, 0); assert.ok(two.tau2_optimizer > 0.7, 'the two-maxima case is in the reference');
});

for (const c of ref.cases) {
  const rows = c.study.map((s, i) => ({ study: s, treatment: c.treatment[i], interval: String(c.interval[i]), events: c.events[i], ptime: c.ptime[i] }));
  for (const f of c.fits) {
    const iterated = f.method !== 'DL';
    const tol = iterated ? 1e-6 : 1e-9;
    for (const model of (iterated ? ['re'] : ['fe', 're'])) {
      test(c.id + ' correction ' + f.ccTo + ', ' + (model === 'fe' ? 'common effect' : f.method + ' random effects'), () => {
        const r = N.fit(rows, { cc: 0.5, ccTo: f.ccTo, model, method: f.method, ref: 'A' });
        for (const iv of f.intervals) {
          const got = r.intervals[String(iv.interval)];
          assert.ok(got, 'page fitted interval ' + iv.interval + ' (' + r.warnings.join('; ') + ')');
          iv.treat.forEach((t, k) => {
            close(got.effects[t].logHR, model === 'fe' ? iv.fe[k] : iv.re[k], tol, 'interval ' + iv.interval + ' log HR ' + t);
            close(got.effects[t].se, model === 'fe' ? iv.se_fe[k] : iv.se_re[k], tol, 'interval ' + iv.interval + ' SE ' + t);
          });
          if (model === 're' && iv.df > 0) close(got.tau2, iv.tau2, tol, 'interval ' + iv.interval + ' tau2');
        }
        let pooled = 0;
        for (const [k, v] of Object.entries(f.pooled)) {
          const i = k.lastIndexOf('_'); const t = k.slice(0, i);
          if (k.slice(i + 1) !== model) continue;
          assert.ok(r.pooled[t], 'page pooled ' + t);
          close(r.pooled[t].logHR, v[0], tol, 'pooled log HR ' + t);
          close(r.pooled[t].se, v[1], tol, 'pooled SE ' + t);
          pooled++;
        }
        assert.ok(pooled > 0, 'pooled estimates compared');
      });
    }
  }
}
