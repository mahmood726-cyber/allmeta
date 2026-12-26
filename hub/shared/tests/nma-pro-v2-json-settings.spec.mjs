// Export JSON -> Import JSON must bring back the settings that the next Run Analysis uses, not only the stored results.
import { test, expect } from '@playwright/test';

const load = async (page, rows, measure = 'OR') => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.evaluate(async ([rows, effectMeasure]) => {
    const studies = rows.map(([name, treatment1, events1, n1, treatment2, events2, n2, more]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low', ...more }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure, reference: 'P', studies };
    BenchmarkDatasets.loadDataset('t');
    await runAnalysis();
  }, [rows, measure]);
  return page.locator('#advancedResultsContainer');
};
const ROWS = [['s1', 'P', 12, 100, 'A', 8, 100], ['s2', 'P', 20, 150, 'A', 11, 148], ['s3', 'P', 15, 120, 'B', 9, 118], ['s4', 'P', 30, 200, 'B', 14, 205],
  ['s5', 'A', 10, 90, 'B', 9, 95], ['s6', 'P', 18, 130, 'C', 16, 128], ['s7', 'B', 7, 80, 'C', 12, 85], ['s8', 'A', 14, 110, 'C', 13, 112]];

test('Import JSON restores measure, estimator, correction and direction for the next run', async ({ page }) => {
  await load(page, ROWS);
  const read = () => page.evaluate(() => ({
    settings: [AppState.effectMeasure, AppState.estimator, AppState.reference, AppState.smallStudyCorrection, AppState.predictionIntervals, AppState.direction],
    effects: Object.fromEntries(Object.entries(AppState.results.effects.effects).map(([t, e]) => [t, [e.estimate, e.ci_lower, e.ci_upper].map(x => +x.toFixed(6))])),
    order: AppState.ranking.map(r => r.treatment),
  }));
  await page.evaluate(async () => {
    for (const [id, v] of [['effectMeasureSelect', 'RR'], ['estimatorSelect', 'DL'], ['referenceSelect', 'A'], ['smallStudyCorrectionSelect', 'none']]) document.getElementById(id).value = v;
    document.getElementById('predictionCheckbox').checked = false;
    document.querySelector('input[name=direction][value=higher]').checked = true;
    await runAnalysis();
  });
  const before = await read();
  expect(before.settings).toEqual(['RR', 'DL', 'A', 'none', false, 'higher']);
  const [download] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => exportJSON())]);
  const path = await download.path();
  const buffer = (await import('node:fs')).readFileSync(path);

  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.setInputFiles('#fileInput', { name: 'nma.json', mimeType: 'application/json', buffer });
  await expect.poll(() => page.evaluate(() => AppState.studies.length)).toBe(ROWS.length);
  expect(await read()).toEqual(before);
  await page.evaluate(() => runAnalysis());
  expect(await read()).toEqual(before); // was OR, REML, hksj, lower: other numbers and the ranking turned round
});

test('a file with an unknown direction can still be analysed', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const studies = ROWS.map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' }));
  await page.setInputFiles('#fileInput', { name: 'nma.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ studies, options: { effectMeasure: 'RR', direction: 'Higher' } })) });
  await expect.poll(() => page.evaluate(() => AppState.studies.length)).toBe(ROWS.length);
  const run = await page.evaluate(async () => { await runAnalysis(); return [AppState.effectMeasure, AppState.direction, Boolean(AppState.results)]; });
  expect(run).toEqual(['RR', 'lower', true]);
});
