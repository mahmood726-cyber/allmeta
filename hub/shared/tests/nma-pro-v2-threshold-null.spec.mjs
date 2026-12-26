// NMA Pro, Sensitivity tab, Threshold Analysis: for a difference (SMD, RD) no effect is 0. The page measured from 1.
import { test, expect } from '@playwright/test';

const rows = [['s1', 'P', 5.0, 2, 60, 'A', 5.05, 2, 60], ['s2', 'P', 5.1, 2, 55, 'A', 5.0, 2, 58], ['s3', 'P', 5.2, 2.1, 70, 'B', 4.0, 2, 70],
  ['s4', 'P', 4.9, 1.9, 64, 'B', 3.9, 2, 66], ['s5', 'A', 5.0, 2, 50, 'B', 4.1, 2, 50]];

test('a treatment with no effect is not "Robust" on the SMD scale', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const r = await page.evaluate(async rows => {
    const studies = rows.map(([name, treatment1, mean1, sd1, n1, treatment2, mean2, sd2, n2]) => ({ name, treatment1, mean1, sd1, n1, treatment2, mean2, sd2, n2, year: 2000, rob: 'low' }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'SMD', reference: 'P', direction: 'lower', studies };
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

// SMD network with the page's default Hartung-Knapp correction. R (metafor escalc SMD, netmeta 3.4 REML, t with 3 df):
// W vs X -0.775 (-1.561 to 0.012), Y vs X -0.720 (-1.440 to 0.001); 1.96 x se alone would exclude no effect.
const smd = [['a1', 'X', 12.1, 4, 30, 'Y', 10.0, 4.4, 31], ['a2', 'X', 11.7, 5, 45, 'Z', 11.1, 5.2, 41], ['a3', 'Y', 9.2, 3.6, 25, 'Z', 11.3, 4.1, 28],
  ['a4', 'X', 13, 4.5, 60, 'W', 8.4, 4.3, 58], ['a5', 'W', 9.9, 4.9, 33, 'Z', 10.6, 4.6, 36], ['a6', 'X', 12.9, 4.2, 22, 'Y', 9.1, 4.4, 20]];
const showSmd = (page, box) => page.evaluate(async ([rows, box]) => {
  const studies = rows.map(([name, treatment1, mean1, sd1, n1, treatment2, mean2, sd2, n2]) => ({ name, treatment1, mean1, sd1, n1, treatment2, mean2, sd2, n2, year: 2000, rob: 'low' }));
  BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'SMD', reference: 'X', direction: 'lower', studies };
  BenchmarkDatasets.loadDataset('t');
  document.getElementById('smallStudyCorrectionSelect').value = 'hksj';
  await runAnalysis();
  return Object.fromEntries([...document.querySelectorAll(box + ' tbody tr')].map(tr => [tr.cells[0].textContent, [...tr.cells].map(c => c.textContent)]));
}, [smd, box]);

test('"CI crosses null" is read from the interval the page shows', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const t = await showSmd(page, '#thresholdContainer');
  expect([t.W[2], t.Y[2], t.Z[2]]).toEqual(['Yes', 'Yes', 'Yes']);   // was No for W and Y
});
