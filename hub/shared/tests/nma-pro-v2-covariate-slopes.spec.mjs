// NMA Pro, Advanced tab: covariate slopes per treatment (bubble matrix).
import { test, expect } from '@playwright/test';

// The thrombolytics example against tPA; R 4.5.1, metafor 4.8-0 rma.uni: comparator as factor plus covariate, the page's tau2; [slope, SE, p]
const R = { year: [0.07635514, 0.11204149, 0.49556157], meanAge: [-0.07714899, 0.13801680, 0.57617360], propMale: [-2.54674900, 7.27666440, 0.72634731] };

test('covariate slopes stay within a comparator and are judged by their SE', async ({ page }) => {
  page.on('dialog', d => d.accept(d.defaultValue()));
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.evaluate(async () => { loadDemo(); AppState.reference = 'tPA'; updateReferenceSelect(); await runAnalysis(); });
  const r = await page.evaluate(() => MetaRegBubbleMatrix.analyze(AppState.studies, AppState.results));
  // SK is the only treatment with two studies or more to spare against its comparators
  expect(r.bubbles.map(b => b.covariate + ' ' + b.treatment)).toEqual(['year SK', 'meanAge SK', 'propMale SK']);
  for (const b of r.bubbles) [b.slope, b.se, b.p].forEach((v, i) => expect(v).toBeCloseTo(R[b.covariate][i], 4));
  expect(r.nSignificant).toBe(0);
  await page.evaluate(() => runAdvancedMethod('metaregmatrix'));
  await expect(page.locator('#advancedResultsContainer')).toContainText('0 of 3 covariate slopes have p < 0.05');
});
