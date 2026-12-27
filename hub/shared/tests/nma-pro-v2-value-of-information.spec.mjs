// NMA Pro, Advanced tab: value of information on the effect scale.
import { test, expect } from '@playwright/test';

// The thrombolytics example against tPA; R 4.5.1, one million draws from the joint normal distribution of the effects
const R = { evpi: 0.10522, Abb: 0.02119, Lan: 0.03077, SK: 0.00040, TNK: 0.01807, rPA: 0.01601, tPA: 0 };

test('EVPI and EVPPI are those of the mean effects', async ({ page }) => {
  page.on('dialog', d => d.accept(d.defaultValue()));
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.evaluate(async () => { loadDemo(); AppState.reference = 'tPA'; updateReferenceSelect(); await runAnalysis(); });
  const r = await page.evaluate(() => ValueOfInformation.analyze(AppState.ranking, AppState.results));
  expect(Math.abs(r.evpi - R.evpi)).toBeLessThan(0.006);
  expect(r.evppi).toHaveLength(6);
  for (const e of r.evppi) expect(Math.abs(e.evppi - R[e.treatment])).toBeLessThan(0.004);
  await page.evaluate(() => runAdvancedMethod('voi'));
  await expect(page.locator('#advancedResultsContainer')).toContainText('knowing the effect of one treatment against tPA exactly');
});
