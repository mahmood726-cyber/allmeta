// NMA Pro, Advanced > Sample Size Needed. The number of extra studies must really bring the power to 80%.
// R (netmeta 3.4-0, REML): A vs P OR 0.6304, SE 0.2398: 4 more studies give power 0.813, 3 give 0.754. C vs P: 11 (0.815), 10 (0.783).
import { test, expect } from '@playwright/test';

test('additional studies give 80% power, and the estimate keeps its direction', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const r = await page.evaluate(async () => {
    const studies = [['s1', 'P', 12, 100, 'A', 8, 100], ['s2', 'P', 20, 150, 'A', 11, 148], ['s3', 'P', 15, 120, 'B', 9, 118], ['s4', 'P', 30, 200, 'B', 14, 205],
      ['s5', 'A', 10, 90, 'B', 9, 95], ['s6', 'P', 18, 130, 'C', 16, 128], ['s7', 'B', 7, 80, 'C', 12, 85], ['s8', 'A', 14, 110, 'C', 13, 112]]
      .map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', studies };
    BenchmarkDatasets.loadDataset('t');
    document.getElementById('smallStudyCorrectionSelect').value = 'none';
    await runAnalysis();
    return Object.fromEntries(SampleSizeConclusive.analyze(AppState.results, AppState.ranking).analyses.map(a => [a.treatment, a]));
  });
  expect(r.A.status).toBe('Needs more studies');
  expect(r.A.additionalNeeded).toBe(4);
  expect(r.C.additionalNeeded).toBe(11);
  expect(r.A.estimate).toBeCloseTo(0.6304, 3);
  expect(r.B.status).toBe('Already significant');
});

// HKSJ is the page's default and tests with t on df.Q. R, power of the t test at the page's estimate and SE (df.Q = 2 + extra studies):
// A vs P (p = 0.10, df 2): 0 more 0.37, 1 more 0.63, 2 more 0.82; B vs P: 5 more 0.77, 6 more 0.84. With z the panel said 0 more and
// "Sufficient evidence" for A. Weaker A: 2 more 0.77, 3 more 0.88.
test('HKSJ with few degrees of freedom: a non-significant result is never sufficient evidence', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const run = a => page.evaluate(async a => {
    const studies = [['u1', 'P', 30, 100, 'A', a, 100], ['u2', 'P', 32, 100, 'A', a + 1, 100], ['u3', 'P', 25, 100, 'B', 22, 100], ['u4', 'A', 20, 100, 'B', 19, 100]]
      .map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', direction: 'lower', studies };
    BenchmarkDatasets.loadDataset('t');
    document.getElementById('smallStudyCorrectionSelect').value = 'hksj';
    await runAnalysis();
    const r = SampleSizeConclusive.analyze(AppState.results, AppState.ranking);
    return Object.fromEntries(r.analyses.map(x => [x.treatment, { n: x.additionalNeeded, status: x.status, p: AppState.results.effects.effects[x.treatment].pValue }]));
  }, a);
  const r = await run(17);
  expect(r.A.p).toBeGreaterThan(0.05);
  expect(r.A.status).toBe('Needs more studies');
  expect(r.A.n).toBe(2);
  expect(r.B.n).toBe(6);
  expect((await run(18)).A.n).toBe(3);
});

// Two studies of -0.55 and -0.65 (SE 0.20), one df. R's noncentral t: 1 more study gives power 0.745, so 2 are needed.
test('the power behind the count is the noncentral t', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof SampleSizeConclusive !== 'undefined' && typeof Stats !== 'undefined');
  const n = await page.evaluate(() => {
    FrequentistNMA.usableEffects = () => [-0.55, -0.65].map(yi => ({ treatment1: 'A', treatment2: 'P', yi, vi: 0.04 }));
    return SampleSizeConclusive.analyze({
      treatments: ['P', 'A'], reference: 'P', tau2: 0, effects: { reference: 'P', effects: { A: { estimate: -0.6, se: Math.sqrt(0.02), pValue: 0.15, df: 1 } } },
    }, ['A', 'P']).analyses[0].additionalNeeded;
  });
  expect(n).toBe(2);
});
