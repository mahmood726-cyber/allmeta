// NMA Pro, Advanced > Transitivity Dashboard: what the text may conclude from the tests.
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

test('no usable covariate: no claim of imbalance', async ({ page }) => {
  const box = await load(page, ROWS.map(r => [...r, { year: null, rob: '' }]));
  await page.evaluate(() => document.getElementById('runTransitivityDashBtn').click());
  await expect(box).toContainText('Cannot assess');
  await expect(box).not.toContainText('Substantial covariate imbalance');
});

test('no significant difference is not support for transitivity', async ({ page }) => {
  const box = await load(page, ROWS.map((r, i) => [...r, { year: 2000 + i * 3 % 7 }]));
  await page.evaluate(() => document.getElementById('runTransitivityDashBtn').click());
  await expect(box).toContainText('Automated Transitivity Dashboard');
  await expect(box).not.toContainText('supporting the transitivity assumption');
});

test('one imbalanced covariate of four is not "No imbalance detected"', async ({ page }) => {
  const year = [2001, 2002, 2003, 2004, 2015, 2016, 2017, 2018], meanAge = [50, 60, 55, 65, 52, 61, 57, 63], propMale = [0.5, 0.6, 0.4, 0.7, 0.55, 0.62, 0.45, 0.65];
  const box = await load(page, year.map((y, i) => ['s' + i, 'P', 12 + i, 100, i < 4 ? 'A' : 'B', 8 + i, 100, { year: y, meanAge: meanAge[i], propMale: propMale[i], rob: i % 2 ? 'high' : 'low' }]));
  await page.evaluate(() => document.getElementById('runTransitivityDashBtn').click());
  await expect(box.locator('tr', { hasText: 'year' })).toContainText('Imbalanced');
  await expect(box).not.toContainText('No imbalance detected');
  await expect(box).toContainText('Some covariate imbalance detected');
});
