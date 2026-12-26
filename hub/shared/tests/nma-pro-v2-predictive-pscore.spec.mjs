// NMA Pro, Advanced tab: predictive P-scores.
import { test, expect } from '@playwright/test';

// The thrombolytics example against tPA; R 4.5.1, metafor 4.8-0: joint covariance of the effects, tau2 once per contrast
const R = { tPA: 0.45091958, Abb: 0.40057696, Lan: 0.42430670, SK: 0.39010613, TNK: 0.79112418, rPA: 0.54296645 };

test('predictive P-scores use the covariance of the effects and tau2 once', async ({ page }) => {
  page.on('dialog', d => d.accept(d.defaultValue()));
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.evaluate(async () => { loadDemo(); AppState.reference = 'tPA'; updateReferenceSelect(); await runAnalysis(); });
  const got = await page.evaluate(() => PredictivePScore.analyze(AppState.results, { direction: 'lower', effectMeasure: 'OR' }).rows.map(r => [r.treatment, r.predictivePScore]));
  expect(got).toHaveLength(6);
  for (const [t, p] of got) expect(p).toBeCloseTo(R[t], 5);
});
