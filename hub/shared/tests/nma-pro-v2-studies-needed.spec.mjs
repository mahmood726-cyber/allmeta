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
