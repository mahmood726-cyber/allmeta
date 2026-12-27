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

test('a treatment name in the "Not calculated" reason is shown as text', async ({ page }) => {
  page.on('dialog', d => d.accept(d.defaultValue()));
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined' && document.getElementById('studyTableBody'));
  const ref = '<img src=x onerror="window.injected=1">';
  await page.evaluate(async ref => {
    // the same age and share of men in every study: the reason names the reference
    AppState.studies = [1, 2, 3, 4, 5].map(i => ({ name: 'S' + i, treatment1: i % 2 ? 'A' : 'B', events1: 10 + i, n1: 100, treatment2: ref, events2: 20, n2: 100, meanAge: 60, propMale: 0.5 }));
    AppState.reference = ref; renderStudyTable();
    await runAnalysis();
    await runAdvancedMethod('popprediction');
  }, ref);
  const box = page.locator('#advancedResultsContainer');
  await expect(box).toContainText('in comparisons with ' + ref);
  await expect(box.locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => window.injected)).toBeUndefined();
});

// R, metafor 4.8-0: TACC increments n1/(n1+n2), n2/(n1+n2) in S0 only; REML tau2; age centred at 61 (0.5 in every cell gives -0.789795)
const R_TACC = { tau2: 0, log: -0.7848517007, slope: -0.114502514, se: 0.1865190805, slopeSE: 0.07596580465 };

test('the regression uses the zero-cell correction chosen for the main analysis', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined' && document.getElementById('studyTableBody'));
  const r = await page.evaluate(async () => {
    const age = [55, 65, 58, 62, 60, 60], e1 = [0, 12, 9, 15, 10, 8], e2 = [6, 20, 14, 21, 16, 13], n1 = [50, 150, 90, 160, 120, 100], n2 = [90, 80, 95, 100, 110, 120];
    AppState.studies = age.map((meanAge, i) => ({ name: 'S' + i, treatment1: 'A', events1: e1[i], n1: n1[i], treatment2: 'P', events2: e2[i], n2: n2[i], meanAge }));
    AppState.reference = 'P'; renderStudyTable();
    document.getElementById('zeroCellCorrectionSelect').value = 'tacc';
    await runAnalysis();
    const p = PopulationPredictor.predict(AppState.results, AppState.studies, { age: 61 }), t = AppState.results.tau2;
    return { tau2: t, log: Math.log(p.predictions.find(x => x.treatment === 'A').predicted), slope: p.slopes[0].slope, se: p.predictions.find(x => x.treatment === 'A').predSE, slopeSE: p.slopes[0].se };
  });
  for (const k of Object.keys(R_TACC)) expect(r[k]).toBeCloseTo(R_TACC[k], 5);
});
