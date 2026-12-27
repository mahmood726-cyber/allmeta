// NMA Pro, Advanced > Bayes Outlier Downweight. Reference: metafor rstandard() of the network model (treatment dummies, tau2 = 0.2863968).
import { test, expect } from '@playwright/test';

test('the only trial of a comparison can be an outlier', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.evaluate(async () => {
    const studies = [['s1', 'P', 12, 100, 'A', 8, 100], ['s2', 'P', 20, 150, 'A', 30, 148], ['s3', 'P', 15, 120, 'B', 9, 118], ['s4', 'P', 30, 200, 'B', 14, 205],
      ['s5', 'A', 10, 90, 'B', 22, 95], ['s6', 'P', 18, 130, 'C', 16, 128], ['s7', 'B', 7, 80, 'C', 12, 85], ['s8', 'A', 14, 110, 'C', 13, 112]]
      .map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', studies };
    BenchmarkDatasets.loadDataset('t');
    await runAnalysis();
    document.getElementById('runBayesOutlierBtn').click();
  });
  const box = page.locator('#advancedResultsContainer');
  await expect(box).toContainText('Study-Level Diagnostics');
  const rows = await box.locator('table').first().locator('tbody tr').evaluateAll(t => t.map(r => [...r.cells].map(c => c.textContent.trim())));
  const z = Object.fromEntries(rows.map(r => [r[0], Math.abs(Number(r[2]))]));
  const R = { s1: 0.3053, s2: 1.5405, s3: 0.3021, s4: 0.9922, s5: 1.8867, s6: 0.0065, s7: 0.5095, s8: 0.4969 };
  for (const k of Object.keys(R)) expect(z[k], k).toBeCloseTo(R[k], 2);
  expect(rows[0][0]).toBe('s5');
  await expect(box).toContainText('Outlier Flags: 2');
});

// D is joined to the network by one trial only: its residual is 0 by construction (metafor gives no rstandard), so 0% is not a finding.
test('the only trial of a treatment is not testable, not 0%', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.evaluate(async () => {
    const studies = [['s1', 'P', 12, 100, 'A', 8, 100], ['s2', 'P', 20, 150, 'A', 30, 148], ['s3', 'P', 15, 120, 'B', 9, 118], ['s5', 'A', 10, 90, 'B', 22, 95], ['s6', 'P', 60, 130, 'D', 5, 128]]
      .map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', direction: 'lower', studies };
    BenchmarkDatasets.loadDataset('t');
    await runAnalysis();
    document.getElementById('runBayesOutlierBtn').click();
  });
  const cells = name => page.locator('#advancedResultsContainer table').first().locator('tbody tr', { hasText: name }).locator('td');
  await expect(cells('s6')).toHaveText(['s6', 'D|P', 'N/A', 'Not testable', '1.000']);
  await expect(cells('s5').nth(3)).toContainText('%');
});
