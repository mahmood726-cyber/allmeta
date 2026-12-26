// NMA Pro, Ranking tab: POTH is the published measure (Wigle et al. 2025), not a normalised entropy.
import { test, expect } from '@playwright/test';

const rows = [['s1', 'P', 12, 100, 'A', 8, 100], ['s2', 'P', 20, 150, 'A', 11, 148], ['s3', 'P', 15, 120, 'B', 9, 118], ['s4', 'P', 30, 200, 'B', 14, 205],
  ['s5', 'A', 10, 90, 'B', 9, 95], ['s6', 'P', 18, 130, 'C', 16, 128], ['s7', 'B', 7, 80, 'C', 12, 85], ['s8', 'A', 14, 110, 'C', 13, 112]];

test('POTH equals the value from netmeta P-scores', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const r = await page.evaluate(async rows => {
    const studies = rows.map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', direction: 'lower', studies };
    BenchmarkDatasets.loadDataset('t');
    document.getElementById('smallStudyCorrectionSelect').value = 'none';
    await runAnalysis();
    return { poth: AppState.pothResult.poth, text: document.getElementById('pothResults').textContent };
  }, rows);
  // R 4.5.1, netmeta 3.4-0: P <- netrank(n, small.values = "desirable")$ranking.random
  // mean((P - 0.5)^2) / ((4 + 1) / (12 * (4 - 1))) = 0.7293985; the page showed 0.414
  expect(r.poth).toBeCloseTo(0.7293985259, 5);
  expect(r.text).toContain('72.9%');
  expect(r.text).toContain('Wigle');
  expect(r.text).not.toContain('Low precision');
});
