// NMA Pro, Advanced tab: survival models do not invent the survival data they need.
import { test, expect } from '@playwright/test';

test('survival panels say what is missing instead of showing a result', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const run = m => page.evaluate(async m => { await runAdvancedMethod(m); return document.getElementById('advancedResultsContainer').innerText; }, m);

  await page.evaluate(() => { BenchmarkDatasets.loadDataset('smoking'); return runAnalysis(); });   // event counts, OR
  for (const m of ['multistate', 'fp', 'censoradj']) {
    const t = await run(m);
    expect(t, m).toContain('Not calculated');
    expect(t, m).not.toMatch(/\d\.\d{3}/);
  }
  await page.evaluate(() => { BenchmarkDatasets.loadDataset('painkillers'); return runAnalysis(); });   // means, no events
  expect(await run('ipdcox')).toContain('Need at least 2 studies with event counts');

  // with the medians of every arm: rate = ln 2 / median, 0.0693 at 10 months and 0.0462 at 15 months
  const t = await page.evaluate(() => MultiStateNMA.analyze([1, 2, 3].map(i => ({ name: 'S' + i, treatment1: 'A', treatment2: 'B',
    medianPFS1: 10, medianOS1: 20, medianPFS2: 15, medianOS2: 30 }))).transitions);
  expect(t.map(x => [x.treatment, x.monthlyRate])).toEqual([['A', 0.0693], ['B', 0.0462]]);
  const one = await page.evaluate(() => FractionalPolynomialNMA.analyze([1, 2, 3].map(i => ({ name: 'S' + i, treatment1: 'A', treatment2: 'B', logHR: -0.2 - i / 100, seLogHR: 0.1, time: 12 })), {}).nonPHTest.interpretation);
  expect(one).toContain('cannot be checked');
});
