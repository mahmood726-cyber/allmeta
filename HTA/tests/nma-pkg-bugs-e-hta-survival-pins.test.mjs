// HTA Pro survival engines (Survival Analysis panel and partitioned survival model): pins for bug classes taken from
// the 23 Dec 2026 audits of multinma and BUGSnet. Each test runs the engine files the page loads. The page does not
// show these faults on the tested inputs; nothing here is a claim about the R packages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from '../../hub/shared/tests/unit/_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../shared/upper-tail.js');
const { SurvivalAnalysisEngine, PartitionedSurvivalEngine, GompertzDistribution } =
  loadHTA([...CORE, 'engine/survival.js', 'engine/partitioned_survival.js'], ['SurvivalAnalysisEngine', 'PartitionedSurvivalEngine', 'GompertzDistribution'], { AlmTail });
const eng = new SurvivalAnalysisEngine(), psm = new PartitionedSurvivalEngine();
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const DISTS = ['exponential', 'weibull', 'lognormal', 'loglogistic', 'gompertz', 'gamma'];

// a Gompertz curve with rising hazard, digitised every 6 months to 10 years
const S = t => Math.exp(-(0.002 / 0.03) * (Math.exp(0.03 * t) - 1));
const curve = k => { const p = []; for (let t = 0; t <= 120; t += 6) p.push({ time: t * k, survival: S(t) }); return p; };
const fitAt = k => eng.fitAllDistributions(eng.importKaplanMeier(curve(k), { totalPatients: 300 }));

test('the time unit does not change a fitted curve: months, years, weeks and days agree at the same moments (BUGSnet B07, B08)', () => {
  const ref = fitAt(1);
  for (const [unit, k] of [['years', 1 / 12], ['weeks', 4.345], ['days', 30.44]]) {
    const f = fitAt(k);
    assert.deepEqual(f.ranked.map(r => r.distribution), ref.ranked.map(r => r.distribution), `${unit}: same AIC ranking`);
    for (const d of DISTS) {
      assert.ok(f.fits[d].convergence, `${unit} ${d} converged`);
      for (const t of [12, 60, 120, 240]) close(f.fits[d].fitted.survival(t * k), ref.fits[d].fitted.survival(t), 2e-4, `${unit} ${d} S(${t} months)`);
      close(f.fits[d].aic - f.best.aic, ref.fits[d].aic - ref.best.aic, 1e-3, `${unit} ${d} AIC difference from the best`);
    }
  }
});

test('every fitted curve is a survival curve: S(0) = 1, never rising, hazard never negative, also far beyond follow-up', () => {
  const f = fitAt(1);
  for (const d of DISTS) {
    const dist = f.fits[d].fitted;
    assert.equal(dist.survival(0), 1, `${d} S(0)`);
    let prev = 1;
    for (let t = 0.5; t <= 1200; t += 0.5) {
      const s = dist.survival(t);
      assert.ok(s >= 0 && s <= prev + 1e-12, `${d} S(${t}) = ${s} after ${prev}`);
      assert.ok(!(dist.hazard(t) < 0), `${d} hazard(${t})`);
      prev = s;
    }
  }
});

test('a Gompertz curve with a falling hazard is fitted with a negative shape (multinma 137), and the fit is the likelihood maximum', () => {
  const Sg = t => Math.exp(-(0.3 / -0.15) * (Math.exp(-0.15 * t) - 1));
  const pts = []; for (let t = 0; t <= 30; t += 2) pts.push({ time: t, survival: Sg(t) });
  const km = eng.importKaplanMeier(pts, { totalPatients: 1000 });
  const g = eng.fitAllDistributions(km).fits.gompertz;
  assert.ok(g.convergence && g.parameters.a < 0, `shape ${g.parameters.a}`);
  // independent check: the Gompertz log-likelihood of the rebuilt rows on a grid around the fit
  const ll = (a, b) => km.events.reduce((l, e) => l + (e.events > 0 ? e.events * (Math.log(b) + a * e.time) : 0) - (e.events + e.censored) * (b / a) * (Math.exp(a * e.time) - 1), 0);
  let best = -Infinity;
  for (let a = -0.3; a <= -0.01; a += 0.001) for (let lb = -3; lb <= -0.5; lb += 0.005) best = Math.max(best, ll(a, Math.exp(lb)));
  assert.ok(g.logLikelihood >= best - 1e-6, `fit ${g.logLikelihood} vs grid ${best}`);
  // a falling hazard leaves a plateau: S(infinity) = exp(b / a) > 0, and the curve never rises on the way there
  const d = new GompertzDistribution(-0.5, 0.1);
  close(d.survival(1e4), Math.exp(-0.2), 1e-12, 'plateau');
  assert.equal(d.hazard(1e4), 0);
});

test('partitioned survival: Gompertz with a negative shape, and a shape near 0, are the right curves', () => {
  close(psm.gompertzSurvival(10, -0.15, 0.3), Math.exp(-(0.3 / -0.15) * (Math.exp(-1.5) - 1)), 1e-14, 'negative shape');
  for (const shape of [0, 1e-11, -1e-11, 1e-9, -1e-9]) close(psm.gompertzSurvival(10, shape, 0.3), Math.exp(-3), 1e-7, `shape ${shape} is the exponential limit`);
  close(psm.gompertzSurvival(10, 0.05, 0.02, 2), Math.pow(Math.exp(-(0.02 / 0.05) * (Math.exp(0.5) - 1)), 2), 1e-14, 'hazard ratio 2');
});

test('a curve with no events is imported and fitted without a crash; the exponential rate is 0 (multinma 63)', () => {
  const km = eng.importKaplanMeier([{ time: 0, survival: 1 }, { time: 5, survival: 1 }, { time: 10, survival: 1 }]);
  assert.equal(km.totalEvents, 0);
  assert.equal(km.events.reduce((s, e) => s + e.censored, 0), 100);
  const f = eng.fitAllDistributions(km);
  assert.equal(f.fits.exponential.parameters.lambda, 0);
  assert.equal(f.fits.exponential.fitted.survival(10), 1);
  assert.equal(km.medianSurvival, null);
});

test('tied times in a digitised curve (multinma 64) and rows in any order give one non-increasing curve', () => {
  const a = eng.importKaplanMeier([{ time: 0, survival: 1 }, { time: 1, survival: 0.9 }, { time: 1, survival: 0.8 }, { time: 2, survival: 0.7 }]);
  close(a.meanSurvival, 0.95 + 0.75, 1e-12, 'RMST with a vertical step at time 1');
  assert.equal(a.totalEvents, 30);
  const f = eng.fitAllDistributions(a);
  for (const d of ['exponential', 'weibull']) assert.ok(f.fits[d].convergence && Number.isFinite(f.fits[d].logLikelihood), d);
});

test('partitioned survival: RMST and median of an exponential curve are the closed forms when the horizon is a whole number of cycles', () => {
  const ex = t => Math.exp(-0.1 * t);
  for (const [T, c] of [[5, 1 / 12], [10, 1 / 12], [3, 0.1], [40, 1 / 12]]) {
    // trapezoid rule on the cycle grid: error bound c^2 / 12 * (f'(T) - f'(0))
    close(psm.calculateRMST(ex, T, c), (1 - Math.exp(-0.1 * T)) / 0.1, c * c / 12 * 0.1 + 1e-12, `T=${T}, cycle ${c}`);
  }
  close(psm.findMedianSurvival(ex, 100), Math.LN2 / 0.1, 1e-12, 'median');
  assert.equal(psm.findMedianSurvival(ex, 5), null, 'median not reached within the horizon');
});

test('partitioned survival: the trace is a set of probabilities at every cycle (PFS <= OS, states sum to 1, dead never falls)', () => {
  const r = psm.run({ settings: { time_horizon: 20, cycle_length: 1 / 12 },
    parameters: { os_distribution: 'lognormal', os_params: { meanlog: 1.2, sdlog: 0.9 }, os_hr: 0.7, pfs_distribution: 'loglogistic', pfs_params: { scale: 4, shape: 0.8 }, pfs_hr: 0.6 } });
  r.trace.os.forEach((os, i) => {
    assert.ok(r.trace.pfs[i] <= os + 1e-15 && os <= 1 && r.trace.pfs[i] >= 0);
    close(r.trace.pfs[i] + r.trace.progressed[i] + r.trace.dead[i], 1, 1e-12, `cycle ${i}`);
    if (i) assert.ok(r.trace.dead[i] >= r.trace.dead[i - 1] - 1e-15);
  });
  assert.equal(r.trace.os[0], 1);
});
