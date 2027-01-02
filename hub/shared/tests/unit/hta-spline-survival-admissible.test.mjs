// HTA Royston-Parmar spline survival fit: coefficients whose hazard is not positive at an event time are not a model.
// The likelihood used to skip those events, so the search ended at a curve with survival 1 at every time and a
// log-likelihood near 0 (an AIC far below every real model). Reference log-likelihoods: own maximum likelihood with the
// same knots (six starts, restarted Nelder-Mead; /mnt/project-files/hard-checks/round5-hta-decision-2027-01-02/rp_check.cjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const S = require('../../../../HTA/src/engine/survival.js');

function cohort(seed, shape, scale, n, cens) {
  let s = seed; const U = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const m = new Map();
  for (let i = 0; i < n; i++) {
    const t = scale * Math.pow(-Math.log(1 - U()), 1 / shape), c = cens * U() * 2, d = t < c;
    const key = (Math.round(Math.max(0.05, d ? t : c) * 4) / 4 || 0.25).toFixed(2);
    const e = m.get(key) || { time: +key, events: 0, censored: 0 };
    if (d) e.events++; else e.censored++;
    m.set(key, e);
  }
  const events = [...m.values()].sort((a, b) => a.time - b.time);
  let atRisk = n, sv = 1;
  events.forEach(e => { sv *= 1 - e.events / atRisk; e.survival = sv; atRisk -= e.events + e.censored; });
  return events;
}
const CASES = [
  { seed: 11, shape: 0.6, scale: 15, n: 300, cens: 50, ll: -889.370917286 },
  { seed: 12, shape: 1.0, scale: 20, n: 400, cens: 40, ll: -1170.731542104 },
  { seed: 13, shape: 1.6, scale: 12, n: 250, cens: 60, ll: -736.037189612 }
];

for (const c of CASES) {
  test(`spline fit on Weibull(shape ${c.shape}) data reaches the maximum likelihood and is a survival curve`, () => {
    const events = cohort(c.seed, c.shape, c.scale, c.n, c.cens);
    const sp = new S.RoystonParmarSpline();
    const fit = sp.fit(events, { maxIterations: 5000, tolerance: 1e-12 });
    assert.ok(Math.abs(fit.logLikelihood - c.ll) < 1e-4, `log-likelihood ${fit.logLikelihood}, reference ${c.ll}`);
    for (const e of events) if (e.events > 0) assert.ok(sp.hazard(e.time) > 0, `hazard at t = ${e.time}`);
    const last = events[events.length - 1];
    assert.ok(Math.abs(sp.survival(last.time) - last.survival) < 0.1, `S(${last.time}) = ${sp.survival(last.time)}, Kaplan-Meier ${last.survival}`);
  });
}
test('coefficients with a non-positive hazard at an event time have log-likelihood -Infinity', () => {
  const events = cohort(11, 0.6, 15, 300, 50);
  const sp = new S.RoystonParmarSpline();
  sp.fit(events, { maxIterations: 50 });
  assert.equal(sp.evalLogLikelihood(events, [-2, -0.5, 0]), -Infinity);      // cumulative hazard falling with time
});
test('next to a Weibull fit the spline is not ranked hundreds of AIC points ahead', () => {
  const engine = new S.SurvivalAnalysisEngine();
  const res = engine.fitAllDistributions({ events: cohort(12, 1.0, 20, 400, 40) }, { distributions: ['weibull', 'spline'] });
  assert.ok(Math.abs(res.fits.spline.aic - res.fits.weibull.aic) < 10, `spline AIC ${res.fits.spline.aic}, Weibull AIC ${res.fits.weibull.aic}`);
});
test('HTA service worker: activating drops the cache that holds the earlier survival engine', async () => {
  const handlers = {}, deleted = [];
  const caches = { keys: async () => ['hta-pro-v1.0.10-rpackage-bench', 'another-app'], delete: async k => { deleted.push(k); return true; } };
  const self = { addEventListener: (n, f) => { handlers[n] = f; }, clients: { claim: async () => {} } };
  vm.runInNewContext(readFileSync(new URL('../../../../HTA/service-worker.js', import.meta.url), 'utf8'), { self, caches, console: { log() {} }, URL });
  let done; handlers.activate({ waitUntil: p => { done = p; } }); await done;
  assert.deepEqual(deleted, ['hta-pro-v1.0.10-rpackage-bench']);
});
