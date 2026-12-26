// NMA Pro, Advanced tab: panels that draw themselves must still be there when the run ends.
import { test, expect } from '@playwright/test';

test('the self-drawing advanced panels keep their table and plot', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.evaluate(() => { BenchmarkDatasets.loadDataset('smoking'); return runAnalysis(); });
  const got = await page.evaluate(async () => {
    const out = {}, panel = document.getElementById('advancedResultsContainer');
    for (const m of ['gapmap', 'robtraffic', 'samplesize', 'directvsnetwork', 'timeline', 'netevolution', 'indirectprop', 'exclusionimpact', 'metaregmatrix']) {
      await runAdvancedMethod(m);
      out[m] = { text: panel.innerText.trim().length > 40, plots: panel.querySelectorAll('.js-plotly-plot .main-svg').length > 0 };
    }
    return out;
  });
  for (const [m, r] of Object.entries(got)) {
    expect(r.text, `${m}: panel has content`).toBe(true);
    if (!['robtraffic', 'samplesize'].includes(m)) expect(r.plots, `${m}: plot is drawn`).toBe(true);
  }
});
