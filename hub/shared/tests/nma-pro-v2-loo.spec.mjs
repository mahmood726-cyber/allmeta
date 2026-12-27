// NMA Pro, Bayesian tab: LOO-IC. Reference: exact leave-one-out predictive densities in R (each trial left out, tau integrated on a grid of
// 3000 points with the half-normal(0, 0.5) prior, flat prior on the effects): LOO-IC 23.381, p_loo 4.648 for these data.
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

test('LOO-IC is the leave-one-out value, not the in-sample density', async ({ page }) => {
  test.setTimeout(120000);
  await load(page, ROWS.map(r => r[0] === 's2' ? [...r.slice(0, 5), 30, 148] : r[0] === 's5' ? [...r.slice(0, 5), 22, 95] : r));
  const loo = await page.evaluate(async () => {
    await runBayesian();
    return AppState.bayesianResults.summary.modelComparison.LOO;
  });
  expect(Math.abs(loo.LOOIC - 23.381)).toBeLessThan(1);      // in-sample value: 14.08
  expect(Math.abs(loo.pLOO - 4.648)).toBeLessThan(0.6);
  expect(loo.pointwise.every(p => p.pLOO > 0)).toBe(true);
  expect(new Set(loo.pointwise.map(p => p.paretoK.toFixed(3))).size).toBe(8); // it was exactly 0.300 in every row
});

test('generalized Pareto fit recovers a known tail', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined');
  const k = await page.evaluate(() => {
    const S = 20000;
    // quantiles of a Pareto distribution with tail index k: (1 - u)^-k
    return [0.3, 0.6, 1].map(k => BayesianNMA.psisWeights(Array.from({ length: S }, (_, i) => -k * Math.log(1 - (i + 0.5) / S))).k);
  });
  [0.3, 0.6, 1].forEach((want, i) => expect(Math.abs(k[i] - want)).toBeLessThan(0.05));
});
