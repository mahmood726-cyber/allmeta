/**
 * Pairwise Pro R exports. Two scripts could not run in R:
 *  - "Export Frontier Methods (R)": x[-(seq_len(0))] is an EMPTY selection in R, so the trimming loop dropped every
 *    study on its last pass and rma.uni stopped with "Processing terminated since k = 0" for every dataset;
 *  - "Export Pairwise Gap-Fill (R)": class = "error" without "condition" has no conditionMessage() method, so the
 *    script died when weightr or RoBMA was not installed, before the Copas part and the saved summary;
 *  - both asked rma.uni() for estimators it does not have (PL, DL2, CA, BMM, QG) or cannot fit without weights (GENQ).
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('frontier and gap-fill R scripts keep all studies when nothing is trimmed and survive a missing package', async ({ page }) => {
  test.setTimeout(90_000);
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(() => {
    window.__cap = [];
    const orig = URL.createObjectURL;
    URL.createObjectURL = function (b) { if (b && b.text) b.text().then((t) => window.__cap.push(t)); return orig.call(URL, b); };
  });
  await page.goto(BASE + '/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html');
  await page.waitForFunction(() => typeof window.exportTruthCertFrontierMethodsRScript === 'function');
  await page.evaluate(() => loadDemoDataset('BCG'));
  // The quick-start dialog can open on a timer and cover the button, so press it from the page.
  await page.evaluate(() => document.getElementById('runAnalysisBtn').click());
  await page.waitForFunction(() => AppState.results && AppState.results.k > 2, null, { timeout: 40_000 });
  await page.evaluate(() => { window.__cap = []; window.exportTruthCertFrontierMethodsRScript(); window.exportTruthCertPairwiseGapRScript(); });
  await expect.poll(() => page.evaluate(() => window.__cap.filter((t) => /<-/.test(t)).length)).toBe(2);
  const [frontier, gap] = await page.evaluate(() => {
    const s = window.__cap.filter((t) => /<-/.test(t));
    return [s.find((t) => /Frontier Methods R/.test(t)), s.find((t) => /Gap-Fill R/.test(t))];
  });
  expect(frontier).toContain('keep_new <- if (n_trim > 0) sort(keep[ord][-seq_len(n_trim)]) else keep');
  expect(gap).not.toMatch(/structure\(list\(message[^\n]*class = "error"\)/);
  expect(gap).toContain('simpleError("weightr not installed")');
  expect(gap).toContain('simpleError("RoBMA not installed")');

  const pl = await page.evaluate(async () => {
    AppState.settings.tau2Method = 'PL';
    window.__cap = [];
    window.exportTruthCertFrontierMethodsRScript();
    window.exportTruthCertPairwiseGapRScript();
    await new Promise((r) => setTimeout(r, 500));
    return window.__cap.filter((t) => /<-/.test(t));
  });
  expect(pl.length).toBe(2);
  for (const t of pl) {
    expect(t).not.toMatch(/method ?= ?"PL"/);
    expect(t).toContain('the page used the tau2 estimator PL');
  }
});
