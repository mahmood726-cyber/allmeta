// NMA Pro, Advanced > MH-NMA. Reference: meta::metabin, OR, method "MH" and "Inverse" on the two trials of each comparison.
import { test, expect } from '@playwright/test';

test('without zero cells no comparison is reported as a rare-event problem', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.evaluate(async () => {
    const studies = [['s1', 'P', 12, 100, 'A', 8, 100], ['s2', 'P', 20, 150, 'A', 30, 148], ['s3', 'P', 15, 120, 'B', 9, 118], ['s4', 'P', 30, 200, 'B', 14, 205],
      ['s5', 'A', 10, 90, 'B', 22, 95], ['s6', 'P', 18, 130, 'C', 16, 128], ['s7', 'B', 7, 80, 'C', 12, 85], ['s8', 'A', 14, 110, 'C', 13, 112]]
      .map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', studies };
    BenchmarkDatasets.loadDataset('t');
    await runAnalysis();
    document.getElementById('runMHNMABtn').click();
  });
  const box = page.locator('#advancedResultsContainer');
  await expect(box).toContainText('Mantel-Haenszel');
  const rows = await box.locator('tbody tr').evaluateAll(t => t.map(r => [...r.cells].map(c => c.textContent.trim())));
  const get = k => rows.find(r => r[0] === k);
  expect(get('A vs P')).toEqual(['A vs P', '1.236', '0.744 to 2.053', '1.240', expect.any(String), 'No', '']);
  expect(get('B vs P')[1]).toBe('0.469');
  expect(get('B vs P')[3]).toBe('0.470');
  expect(rows.filter(r => r[6] === 'Yes')).toEqual([]);
  await expect(box).not.toContainText('may indicate sensitivity to rare events');
  // one of the two P-A trials gets a zero cell: one study is counted, not every study of the comparison
  const zero = await page.evaluate(() => MantelHaenszelNMA.analyze(AppState.studies.map((s, i) => i ? s : { ...s, events2: 0 }), { effectMeasure: 'OR', reference: 'P' }).zeroCellStudies.map(z => z.study));
  expect(zero).toEqual(['s1']);
});
