// RoBMA 5.0.0 fault-register benchmark, lane B, fault class F5 (censored / overflowing Bayes factors).
// HTA Pro "Model-averaged estimate, BIC weights (simplified, RoBMA-style)": AdvancedPublicationBias.robma().
// The "weight ratio, effect vs none" was probH1 / (1 - probH1). Once the weight of the no-effect models falls
// below about 1e-13 the subtraction 1 - probH1 loses its digits: the ratio is wrong (2 % at 1.5e14), then becomes
// the spurious exact value 9007199254740991 (= 2^53 - 1, when the true ratio is 3.4e22), then Infinity, which the
// page shows as "N/A" and JSON exports as null, beside a weight printed as "1.000".
//
// Independent reference (python 3, 24 Dec 2026): the page's own 12 BIC-approximated models written out by hand
// (effect 0 or the inverse-variance mean; tau2 = max(0, (Q - (k-1)) / C) about that mean; normal log-likelihood;
// selection models penalised by 0.5 |#(p < .05) - 0.05 k|; minus 0.5 * parameters * log k), then
// log ratio = logsumexp(effect models) - logsumexp(no-effect models), which never subtracts from 1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const { AdvancedPublicationBias } = loadHTA([...CORE, 'engine/frontierMeta.js'], ['AdvancedPublicationBias'], { AlmTail });
const data = (mu, se, k) => Array.from({ length: k }, (_, i) => ({ effect: mu + 0.01 * ((i * 7) % 5 - 2), se }));
// [mean effect, SE, studies, reference log ratio effect vs none, reference log ratio bias vs none]
const CASES = [
  [0.02, 0.2, 6, -0.8750464013, -0.3527325541],
  [0.5, 0.1, 8, 17.1259605266, -4.1465735903],
  [0.8, 0.05, 10, 32.6290219490, -5.2081453659],
  [1.5, 0.03, 12, 51.8923305027, -6.2493061443],
  [3, 0.01, 20, 105.8376612813, -10.3047189562],
];

test('weight ratio effect vs none equals the log-space reference at every size (no 2^53 - 1, no Infinity)', () => {
  const e = new AdvancedPublicationBias();
  for (const [mu, se, k, logEffect, logBias] of CASES) {
    const r = e.robma(data(mu, se, k));
    assert.ok(Math.abs(r.logBayesFactor.effect - logEffect) <= 1e-7, `log ratio (mean ${mu}): page ${r.logBayesFactor && r.logBayesFactor.effect}, reference ${logEffect}`);
    assert.ok(Math.abs(r.logBayesFactor.publicationBias - logBias) <= 1e-7, `log bias ratio (mean ${mu})`);
    assert.ok(Math.abs(r.bayesFactor.effect / Math.exp(logEffect) - 1) <= 1e-6, `ratio (mean ${mu}): page ${r.bayesFactor.effect}, reference ${Math.exp(logEffect)}`);
    assert.ok(Math.abs(r.bayesFactor.publicationBias / Math.exp(logBias) - 1) <= 1e-6, `bias ratio (mean ${mu})`);
    // the weight of "no effect" is small but not zero, and it is consistent with the ratio
    assert.ok(r.posteriorProbabilities.H0 > 0, `weight of no effect (mean ${mu}) must not be exactly 0`);
    assert.ok(Math.abs(Math.log(r.posteriorProbabilities.H1 / r.posteriorProbabilities.H0) - logEffect) <= 1e-6, `weights and ratio agree (mean ${mu})`);
  }
});

test('what the page prints: a bound for a weight that rounds to 1 or 0, a power of ten for a huge ratio; the export keeps the number', () => {
  const e = new AdvancedPublicationBias();
  const small = e.robma(data(0.02, 0.2, 6));
  assert.equal(small.display.weightEffect, '0.294'); assert.equal(small.display.ratioEffect, '0.417'); assert.equal(small.display.weightPublicationBias, '0.413');
  const big = e.robma(data(1.5, 0.03, 12));
  assert.equal(big.display.weightEffect, '> 0.999');           // not "1.000"
  assert.equal(big.display.ratioEffect, '3.44 × 10^22');       // not 9007199254740991.000
  assert.equal(big.display.weightPublicationBias, '0.002');
  const huge = e.robma(data(3, 0.01, 20));
  assert.equal(huge.display.ratioEffect, '9.22 × 10^45');      // not "N/A"
  assert.equal(huge.display.weightPublicationBias, '< 0.001'); // 0.0000335, not "0.000"
  assert.notEqual(JSON.parse(JSON.stringify(huge)).bayesFactor.effect, null);
  // beyond the range of a double the ratio itself cannot be a number: the log is exported, and the display is still a power of ten
  const beyond = e.robma(Array.from({ length: 400 }, (_, i) => ({ effect: 5 + 0.001 * (i % 3), se: 0.01 })));
  assert.ok(Number.isFinite(beyond.logBayesFactor.effect) && beyond.logBayesFactor.effect > 709.78);
  assert.equal(beyond.display.ratioEffect, '8.38 × 10^1165');   // log ratio 2684.637 / ln 10 = 1165.923
  assert.ok(beyond.posteriorProbabilities.H0 === 0 && beyond.display.weightEffect === '> 0.999');   // a weight of 1 is still shown as a bound
  const ui = fs.readFileSync(new URL('../../../../HTA/src/ui/advancedUI.js', import.meta.url), 'utf8');
  assert.match(ui, /results\.display\.weightEffect/); assert.match(ui, /results\.display\.ratioEffect/); assert.match(ui, /results\.display\.weightPublicationBias/);
});
