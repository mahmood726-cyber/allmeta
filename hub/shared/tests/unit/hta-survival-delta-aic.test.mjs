// The fit table's Delta AIC is AIC minus the lowest AIC (Burnham & Anderson). It was AIC minus the AIC of the first
// distribution in the list, the exponential, so whenever another model was best the exponential showed 0 and models
// between the two showed negative values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';
const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');   // the page loads it before the engines
const { SurvivalAnalysisEngine } = loadHTA([...CORE, 'engine/survival.js'], ['SurvivalAnalysisEngine'], { AlmTail });

test('Delta AIC is measured from the best model, whatever the order of the list', () => {
  const engine = new SurvivalAnalysisEngine();
  // S(t) = exp(-(t/20)^1.8): a Weibull curve, so the exponential fits worst
  const points = [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30].map(time => ({ time, survival: Math.exp(-((time / 20) ** 1.8)) }));
  const names = ['exponential', 'weibull', 'lognormal', 'loglogistic', 'gompertz', 'gamma'];
  for (const distributions of [names, [...names].reverse()]) {
    const { ranked } = engine.fitAllDistributions(engine.importKaplanMeier(points), { distributions });
    assert.equal(ranked.length, 6);
    const best = Math.min(...ranked.map(r => r.aic));
    for (const model of ranked) {
      assert.ok(Math.abs(model.deltaAIC - (model.aic - best)) < 1e-9, `${model.distribution}: ${model.deltaAIC}, expected ${model.aic - best}`);
      assert.ok(model.deltaAIC >= 0);
    }
    assert.ok(ranked.find(r => r.distribution === 'exponential').deltaAIC > 5);
  }
});
