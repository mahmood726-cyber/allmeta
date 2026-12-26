// NMA Pro, Advanced tab: component effects when the trials only show differences between components.
import { test, expect } from '@playwright/test';

// R 4.5.1, netmeta 3.4-0, common effect against "No contact", the page's smoking example: [estimate, SE]
const R = {
  'Group counselling': [1.08026072, 0.13408855],
  'Individual counselling': [0.98612585, 0.12431794],
  'Self-help': [0.58489079, 0.13037246]
};

test('component effects are against the reference, not limits near 9800', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const run = opts => page.evaluate(o => EnhancedCNMA.analyze(BenchmarkDatasets.datasets.smoking.studies, { effectMeasure: 'OR', ...o }), opts);
  const res = await run({ reference: 'No contact' });
  expect(res.inactive).toBe('No contact');
  expect(res.componentEffects.map(c => c.component).sort()).toEqual(Object.keys(R));
  for (const c of res.componentEffects) {
    expect(c.estimate).toBeCloseTo(R[c.component][0], 5);
    expect(c.se).toBeCloseTo(R[c.component][1], 5);
  }
  const none = await run({ reference: 'Usual care + leaflet' });
  expect(none.applicable).toBe(false);
  expect(none.message).toContain('cannot be separated');

  await page.evaluate(async () => { BenchmarkDatasets.loadDataset('smoking'); await runAnalysis(); await runAdvancedMethod('ecnma'); });
  await expect(page.locator('#advancedResultsContainer')).toContainText('taken as inactive');
  expect(await page.innerText('#advancedResultsContainer')).not.toMatch(/9[78]\d\d\.|\?/);
});
