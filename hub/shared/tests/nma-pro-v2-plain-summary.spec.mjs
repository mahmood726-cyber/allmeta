// NMA Pro, Advanced > Plain Language Summary (text for patients).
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

test('Copy works, and "not significant" is not called similar or best', async ({ page }) => {
  const box = await load(page, ROWS.filter(r => r[4] !== 'B' && r[1] !== 'B').map(r => r.map(v => v === 'A' ? 'A & "B"' : v)));
  await page.evaluate(() => {
    window.__copied = null;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__copied = t; } } });
    document.getElementById('runPlainLangBtn').click();
  });
  await expect(box).toContainText('Plain Language Summary');
  await expect(box).not.toContainText('Summary copied');           // code of the button was visible
  await expect(box).toContainText('A & "B"');
  await expect(box).not.toContainText('&amp;');
  await expect(box).not.toContainText('Similar');
  await expect(box).not.toContainText('Best treatment overall');
  await expect(box).toContainText('not clearly better than P');
  await page.evaluate(() => [...document.querySelectorAll('#advancedResultsContainer button')].find(b => b.textContent.includes('Copy Text')).click());
  await expect.poll(() => page.evaluate(() => window.__copied)).toContain('A & "B"');
});
