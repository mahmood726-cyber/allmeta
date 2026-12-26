// NMA Pro, Advanced tab: predicted effects in a target population.
import { test, expect } from '@playwright/test';

// The thrombolytics example against tPA; R 4.5.1, metafor 4.8-0 rma.uni with the page's tau2, covariates centred at the target
const R = {
  Abb: [0.77625175, 0.56380529], Lan: [0.63479796, 0.51792639], SK: [0.53574949, 0.34953342],
  TNK: [0.28470776, 0.46930991], rPA: [0.51561679, 0.44586095], age: [0.11794840, 0.07763074]
};
const BOTH = { Abb: -2.19075169, Lan: -2.09875864, SK: -2.36298989, TNK: -2.71724906, rPA: -2.38861118, slopes: [0.31168038, 14.23929421] };

test('the adjustment is estimated from the studies, not fixed in advance', async ({ page }) => {
  page.on('dialog', d => d.accept(d.defaultValue()));
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.evaluate(async () => { loadDemo(); AppState.reference = 'tPA'; updateReferenceSelect(); await runAnalysis(); });
  const run = target => page.evaluate(t => PopulationPredictor.predict(AppState.results, AppState.studies, t), target);
  const age = await run({ age: 65 });
  for (const p of age.predictions.filter(p => p.treatment !== 'tPA')) {
    expect(Math.log(p.predicted)).toBeCloseTo(R[p.treatment][0], 5);
    expect(p.predSE).toBeCloseTo(R[p.treatment][1], 5);
  }
  expect(age.slopes[0].slope).toBeCloseTo(R.age[0], 5);
  expect(age.slopes[0].se).toBeCloseTo(R.age[1], 5);
  expect(age.predictions.find(p => p.treatment === 'tPA').predicted).toBe(1);
  const both = await run({ age: 65, propMale: 0.5 });
  for (const p of both.predictions.filter(p => p.treatment !== 'tPA')) expect(Math.log(p.predicted)).toBeCloseTo(BOTH[p.treatment], 4);
  both.slopes.forEach((b, i) => expect(b.slope).toBeCloseTo(BOTH.slopes[i], 4));

  const panel = () => page.evaluate(async () => { await runAdvancedMethod('popprediction'); return document.getElementById('advancedResultsContainer').innerText; });
  expect(await panel()).toContain('Network meta-regression of 10 studies');
  // Studies without ages or sex: nothing to estimate from
  await page.evaluate(async () => { AppState.studies.forEach(s => { delete s.meanAge; delete s.propMale; }); await runAnalysis(); });
  expect(await panel()).toContain('no study reports mean age or share of men');
});
