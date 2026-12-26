// NMA Pro, Sensitivity tab, Threshold Analysis: for a difference (SMD, RD) no effect is 0. The page measured from 1.
import { test, expect } from '@playwright/test';

const rows = [['s1', 'P', 5.0, 2, 60, 'A', 5.05, 2, 60], ['s2', 'P', 5.1, 2, 55, 'A', 5.0, 2, 58], ['s3', 'P', 5.2, 2.1, 70, 'B', 4.0, 2, 70],
  ['s4', 'P', 4.9, 1.9, 64, 'B', 3.9, 2, 66], ['s5', 'A', 5.0, 2, 50, 'B', 4.1, 2, 50]];

test('a treatment with no effect is not "Robust" on the SMD scale', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const r = await page.evaluate(async rows => {
    const studies = rows.map(([name, treatment1, mean1, sd1, n1, treatment2, mean2, sd2, n2]) => ({ name, treatment1, mean1, sd1, n1, treatment2, mean2, sd2, n2, year: 2000, rob: 'low' }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'SMD', reference: 'P', studies };
    BenchmarkDatasets.loadDataset('t');
    await runAnalysis();
    const read = root => Object.fromEntries([...document.querySelectorAll(root + ' tbody tr')].map(tr => [tr.cells[0].textContent, [...tr.cells].map(c => c.textContent)]));
    const main = read('#thresholdContainer');
    await runAdvancedMethod('threshold');
    const { effects } = AppState.results.effects;
    return { main, advanced: read('#advancedResultsContainer'), z: Object.fromEntries(['A', 'B'].map(t => [t, Math.abs(effects[t].estimate) / effects[t].se])) };
  }, rows);
  // distance to no effect in standard errors is |estimate| / SE; A has SMD -0.03, p = 0.78 (was 8.99 SE, "Robust")
  expect(r.main.A.slice(2)).toEqual(['Yes', r.z.A.toFixed(2), 'Very Fragile']);
  expect(Number(r.main.A[3])).toBeLessThan(0.5);
  expect(r.main.B.slice(2, 4)).toEqual(['No', r.z.B.toFixed(2)]);
  expect(r.advanced.A.at(-1)).toBe('Very Fragile');
});
