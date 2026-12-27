// HTA Pro survival distributions (HTA/src/engine/survival.js): values before time 0 and far in the tail.
// Class: hazard or density positive at negative times, and tails lost on the log scale (class reported in the 23 Dec
// 2026 audit of multinma, rows 123-125 for its M-spline functions).
// On main before this change: exponential S(-5) = exp(5 * lambda) > 1 with a negative cumulative hazard; exponential and
// Gompertz hazard and density positive at negative times; Weibull and log-logistic cumulative hazard NaN at negative
// times; log-normal hazard 0 once S < 1e-10 and cumulative hazard stuck at 23.03; Gompertz density NaN far out.
// The page draws curves from time 0 only, so these were engine-level values, not numbers shown on the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const D = loadHTA([...CORE, 'engine/survival.js'], ['ExponentialDistribution', 'WeibullDistribution', 'LogNormalDistribution', 'LogLogisticDistribution', 'GompertzDistribution', 'GeneralizedGammaDistribution'], { AlmTail });
const dists = {
  exponential: new D.ExponentialDistribution(0.0113),
  weibull: new D.WeibullDistribution(0.01, 1.6),
  lognormal: new D.LogNormalDistribution(4.5, 0.6),
  loglogistic: new D.LogLogisticDistribution(0.012, 2.2),
  gompertz: new D.GompertzDistribution(0.03, 0.002),
  gamma: new D.GeneralizedGammaDistribution(4.6, 0.5, 0.4),
};

for (const [name, d] of Object.entries(dists)) {
  test(`${name}: before time 0 survival is 1 and hazard, cumulative hazard and density are 0`, () => {
    for (const t of [-5, -1e-9, -1e6]) {
      assert.equal(d.survival(t), 1, `S(${t})`);
      assert.equal(d.hazard(t), 0, `h(${t})`);
      assert.equal(d.cumHazard(t), 0, `H(${t})`);
      assert.equal(d.density(t), 0, `f(${t})`);
    }
    assert.equal(d.survival(0), 1);
    assert.equal(d.cumHazard(0), 0);
  });
  test(`${name}: from time 0 on, values are finite or a clean limit, S = exp(-H) and f = h S`, () => {
    for (const t of [0, 1e-300, 0.5, 30, 200, 1e4, 1e6]) {
      const S = d.survival(t), h = d.hazard(t), H = d.cumHazard(t), f = d.density(t);
      for (const [k, v] of [['S', S], ['h', h], ['H', H], ['f', f]]) assert.ok(!Number.isNaN(v) && v >= 0, `${k}(${t}) = ${v}`);
      assert.ok(S <= 1);
      if (S > 1e-9 && name !== 'gamma') assert.ok(Math.abs(Math.exp(-H) - S) <= 1e-12, `exp(-H(${t})) = ${Math.exp(-H)} vs S ${S}`);
      if (S > 0 && Number.isFinite(h)) assert.ok(Math.abs(f - h * S) <= 1e-12 * Math.max(1, f), `f(${t}) = h S`);
    }
  });
}

test('exponential at time 0 keeps its hazard and density (lambda), as before', () => {
  assert.equal(dists.exponential.hazard(0), 0.0113);
  assert.equal(dists.exponential.density(0), 0.0113);
});

test('log-normal far tail: hazard stays positive and the cumulative hazard keeps growing', () => {
  const d = dists.lognormal;
  // closed forms on the log scale: H = -log Q(z), h = phi(z) / (sigma t Q(z)), with Q from the shared upper-tail routine
  for (const t of [5000, 1e4, 1e6]) {
    const z = (Math.log(t) - 4.5) / 0.6, Q = AlmTail.pnormUpper(z);
    assert.ok(Q < 1e-9 && Q > 0, `t=${t} is in the tail: ${Q}`);
    assert.ok(Math.abs(d.cumHazard(t) + Math.log(Q)) <= 1e-9 * Math.abs(Math.log(Q)), `H(${t}) = ${d.cumHazard(t)} vs ${-Math.log(Q)}`);
    const h = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI) / (0.6 * t * Q);
    assert.ok(Math.abs(d.hazard(t) - h) <= 1e-9 * h, `h(${t}) = ${d.hazard(t)} vs ${h}`);
    // Mills-ratio bounds: z < phi/Q < z + 1/z
    assert.ok(d.hazard(t) * 0.6 * t > z && d.hazard(t) * 0.6 * t < z + 1 / z);
  }
  assert.ok(d.cumHazard(1e6) > d.cumHazard(1e4) && d.cumHazard(1e4) > 23.1);
});
