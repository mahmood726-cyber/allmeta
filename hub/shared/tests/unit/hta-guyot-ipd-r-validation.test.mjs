// HTA guyotIPD.js against the Guyot et al. (2012) algorithm as implemented in IPDfromKM 0.1.10.
// IPDfromKM needs dplyr and survival, which do not load in webR, so the reference
// (hta-guyot-ipd-r-validation.R -> .json) is IPDfromKM::preprocess (without its outlier filter) and getIPD
// transcribed to base R with the loops unchanged. 24 curves: 40 to 400 patients, light / heavy / administrative
// censoring, every event time or every third, a risk table of 6, 3 or no time points.
// Parametric fits: censored maximum likelihood by optim + Newton in base R.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const H = loadHTA([...CORE, 'engine/guyotIPD.js'], ['GuyotIPDEngine'], { AlmTail });
const fx = readFixture('hta-guyot-ipd-r-validation.json');
const eng = new H.GuyotIPDEngine();
const run = c => eng.reconstruct(
  c.km.time.map((t, i) => ({ time: t, survival: c.km.surv[i] })),
  c.variant === 'norisk' ? [] : c.trisk.map((t, i) => ({ time: t, nRisk: c.nrisk[i] })), c.n);

test('fixture: 24 curves, all four input variants', () => {
  assert.equal(fx.cases.length, 24);
  for (const v of ['full', 'thin', 'norisk', 'coarse']) assert.ok(fx.cases.some(c => c.variant === v), v);
});

test('reconstruct returns the same patients as getIPD: every time and every status', () => {
  for (const c of fx.cases) {
    const r = run(c);
    assert.equal(r.ipd.length, c.ipd.time.length, `${c.id} patients`);
    assert.equal(r.nEvents, c.nEvents, `${c.id} events`);
    r.ipd.forEach((p, i) => {
      assert.equal(p.event, c.ipd.status[i], `${c.id} status of patient ${i + 1}`);
      assert.ok(Math.abs(p.time - c.ipd.time[i]) < 1e-12, `${c.id} time of patient ${i + 1}: ${p.time} vs ${c.ipd.time[i]}`);
    });
  }
});

// IPDfromKM 0.1.10 lets equation 6 give -1 events at the second 0.5 here, and returns 20 events for 19 patients.
test('a flat piece of the curve never gives more events than patients', () => {
  const r = eng.reconstruct([1, 0.5, 0.5, 0].map((survival, time) => ({ time, survival })), [], 19);
  assert.equal(r.nPatients, 19);
  assert.equal(r.nEvents, 19);
  assert.deepEqual([1, 3].map(t => r.ipd.filter(p => p.time === t).length), [10, 9]);
});

test('the reconstructed Kaplan-Meier curve reproduces the published one', () => {
  for (const c of fx.cases) {
    const r = run(c);
    // with only 3 at-risk numbers the algorithm itself (R gives the same patients) can be up to 0.11 off
    const limit = c.variant === 'coarse' ? 0.12 : 0.03;
    assert.ok(r.validation.maxDeviation < limit, `${c.id} max deviation ${r.validation.maxDeviation}`);
  }
});

test('reconstruct is deterministic and ignores the seed', () => {
  const c = fx.cases[3];
  const km = c.km.time.map((t, i) => ({ time: t, survival: c.km.surv[i] }));
  const nr = c.trisk.map((t, i) => ({ time: t, nRisk: c.nrisk[i] }));
  const a = eng.reconstruct(km, nr, c.n, { seed: 1 }), b = eng.reconstruct(km, nr, c.n, { seed: 999 });
  assert.deepEqual(Array.from(a.ipd, p => [p.time, p.event]), Array.from(b.ipd, p => [p.time, p.event]));
});

test('fitSurvivalToIPD equals censored maximum likelihood (exponential, Weibull, log-normal, log-logistic)', () => {
  for (const c of fx.cases) {
    const ipd = c.ipd.time.map((t, i) => ({ time: t, event: c.ipd.status[i] }));
    for (const f of eng.fitSurvivalToIPD(ipd)) {
      const R = c.fits[f.distribution];
      assert.ok(!f.error, `${c.id} ${f.distribution} ${f.error}`);
      assert.ok(Math.abs(f.logLik - R.ll) < 1e-8, `${c.id} ${f.distribution} logLik ${f.logLik} vs ${R.ll}`);
      Object.values(f.parameters).forEach((v, i) =>
        assert.ok(Math.abs(v - R.p[i]) < 1e-6 * Math.abs(R.p[i]), `${c.id} ${f.distribution} par ${i}: ${v} vs ${R.p[i]}`));
    }
  }
});

// guyotIPD.js is written from the equations of the 2012 paper, so it can be loaded next to the GPL-3 engines of the page.
test('guyotIPD.js carries no GPL-2-only licence', () => {
  const src = readFileSync(new URL('../../../../HTA/src/engine/guyotIPD.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src.slice(0, 600), /GPL-2/);
});

const DROP = {
  km: [[0,1],[1,0.9],[2,0.9],[2,0.8],[3,0.7],[4,0.72],[5,0.6],[7,0.4]],
  risk: [[0,20],[3,14],[6,6],[9,2]], n: 20,
  ipd: [[0.5,0],[1,1],[1,1],[1.5,0],[2,1],[2,1],[3,1],[3.5,0],[3.5,0],[3.5,0],[4.5,0],[4.5,0],[4.5,0],[5,1],[7,1],[7,1],[7,0],[7,0],[7,0],[7,0]]
};
test('vertical drops, a curve that rises by a digitising error, and a risk time after the curve ends', () => {
  const at = (pts, risk, n) => eng.reconstruct(pts.map(([time, survival]) => ({ time, survival })), risk.map(([time, nRisk]) => ({ time, nRisk })), n);
  // two reads at t = 2 (top and bottom of a step) and 0.72 read after 0.70: values from IPDfromKM's getIPD (the
  // port that stood here until 26 December 2026)
  const r = at(DROP.km, DROP.risk, DROP.n);
  assert.deepEqual(Array.from(r.ipd, p => [p.time, p.event]), DROP.ipd);
});
