// HTA evsi.js against closed-form EVSI computed in R (hta-evsi-r-validation.R):
// normal prior with a normal study (unit normal loss), beta prior with a
// binomial study (exact sum over the beta-binomial predictive distribution).
// The engine works from PSA samples, so it is fed a noise-free sample: 100,000
// values at evenly spaced probabilities of the prior, net benefit a + b * theta.
// The engine estimates the conditional mean in 50 bins, which limits how
// closely any sample-based answer can match the closed form; tolerances below
// are stated as a share of EVPPI or of the standard deviation of net benefit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';
import { normalGrid, betaGrid } from './_evsi_grid.mjs';

const H = loadHTA([...CORE, 'engine/evsi.js'], ['EVSIEngine']);
const fx = readFixture('hta-evsi-r-validation.json');
const N = 100000;
const e = new H.EVSIEngine();
const psa = (th, c) => ({ iterations: th.map(t => ({ params: { t }, nmb: c.a + c.b * t })) });

test('normal study: EVPPI and EVSI match the unit normal loss', () => {
  for (const c of fx.normal) {
    const th = normalGrid(N, c.m0, c.s0), sdINB = Math.abs(c.b) * c.s0;
    const k = Math.abs(c.a + c.b * c.m0) / sdINB;
    fx.n.forEach((n, i) => {
      const r = e.compute(psa(th, c), { sampleSize: n, parameter: 't', dataVarianceMultiplier: c.mult });
      const tag = `k=${k} mult=${c.mult} n=${n}`;
      assert.ok(relDiff(r.proportionResolved, n / (n + c.mult)) < 1e-9, `${tag}: proportion resolved`);
      assert.ok(relDiff(r.evppi, c.evppi) < 0.01, `${tag}: EVPPI ${r.evppi} vs R ${c.evppi}`);
      assert.ok(Math.abs(r.evsi - c.evsi[i]) < 0.003 * sdINB, `${tag}: EVSI ${r.evsi} vs R ${c.evsi[i]}`);
      if (k <= 1) assert.ok(Math.abs(r.evsi - c.evsi[i]) < 0.02 * c.evppi, `${tag}: EVSI ${r.evsi} vs R ${c.evsi[i]} (share of EVPPI)`);
      assert.ok(r.evsi <= r.evppi + 1e-9, `${tag}: EVSI does not exceed EVPPI`);
    });
  }
});

test('binomial study: EVPPI matches; EVSI matches the beta-binomial sum within the moment-matching error', () => {
  for (const c of fx.binomial) {
    const th = betaGrid(N, c.alpha, c.beta);
    fx.n.forEach((n, i) => {
      const r = e.compute(psa(th, c), { sampleSize: n, parameter: 't', dataModel: 'binomial' });
      const tag = `Beta(${c.alpha},${c.beta}) a=${c.a.toFixed(0)} n=${n}`;
      assert.ok(relDiff(r.proportionResolved, n / (n + c.alpha + c.beta)) < 1e-3, `${tag}: proportion resolved ${r.proportionResolved}`);
      assert.ok(relDiff(r.evppi, c.evppi) < 0.002, `${tag}: EVPPI ${r.evppi} vs R ${c.evppi}`);
      const share = Math.abs(r.evsi - c.evsi[i]) / c.evppi;
      assert.ok(share < (n >= 50 ? 0.015 : 0.10), `${tag}: EVSI ${r.evsi} vs R ${c.evsi[i]}`);
    });
  }
});

test('no study gives zero; population EVSI uses the discounted population', () => {
  const c = fx.normal[0], th = normalGrid(2000, c.m0, c.s0);
  assert.equal(e.compute(psa(th, c), { sampleSize: 0, parameter: 't' }).evsi, 0);
  const p = fx.population, r = e.populationEVSI(p.evsi, p.population, p.horizon, p.rate);
  assert.ok(relDiff(r.effectivePopulation, p.effective) < 1e-13);
  assert.ok(relDiff(r.populationEVSI, p.evsi * p.effective) < 1e-13);
});
