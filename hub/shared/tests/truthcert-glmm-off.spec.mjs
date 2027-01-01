/**
 * Pairwise Pro "GLMM Rare-Event" card. It showed four rows named after metafor's rma.glmm models that were other
 * methods (fixed-effect inverse variance, Mantel-Haenszel, Peto; tau2 always 0) plus a UM.RS fit whose fixed 13-point
 * quadrature misses large trials. Full dat.bcg, OR and SE(log OR): page 0.438 (0.046); metafor 4.8-0
 * rma.glmm(model = "UM.RS") 0.467 (0.182), UM.FS 0.475 (0.176), CM.AL 0.486 (0.174). The card now fits nothing.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('GLMM card shows no estimate, points to the checked page, and its R script still exports', async ({ page }) => {
  test.setTimeout(90_000);
  page.on('dialog', (d) => d.accept());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.__cap = [];
    const orig = URL.createObjectURL;
    URL.createObjectURL = function (b) { if (b && b.text) b.text().then((t) => window.__cap.push(t)); return orig.call(URL, b); };
  });
  await page.goto(BASE + '/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html');
  await page.waitForFunction(() => typeof window.runGLMMFamilySuite === 'function');
  await page.evaluate(() => loadDemoDataset('BCG'));
  await page.evaluate(() => document.getElementById('runAnalysisBtn').click());
  await page.waitForFunction(() => AppState.results && AppState.results.k > 2, null, { timeout: 40_000 });
  const button = page.locator('#glmmAdvancedCard button', { hasText: 'Run GLMM' });
  await expect(button).toHaveCount(1, { timeout: 20_000 });
  // The card itself is switched off; a call from anywhere else gives the same answer.
  await expect(button).toBeDisabled();
  await expect(page.locator('#glmmAdvancedCard')).toContainText('Not fitted on this page');
  await page.evaluate(() => window.runGLMMAdvanced());

  const out = page.locator('#glmmAdvancedResults');
  await expect(out).toContainText('did not match R');
  await expect(out.locator('a')).toHaveAttribute('href', '../rare-events-glmm/');
  expect(await out.textContent()).not.toMatch(/\d\.\d{2,}/);
  const rows = await page.evaluate(() => window.runGLMMFamilySuite().rows);
  expect(rows.map((r) => r.family)).toEqual(['UM.FS', 'UM.RS', 'CM.EL', 'CM.AL']);
  for (const r of rows) expect(r.estimate).toBeUndefined();

  await page.evaluate(() => { window.__cap = []; document.getElementById('tcExportGlmmRBtn').click(); });
  await expect.poll(() => page.evaluate(() => window.__cap.filter((t) => /rma\.glmm/.test(t)).length)).toBe(1);
  const script = await page.evaluate(() => window.__cap.find((t) => /rma\.glmm/.test(t)));
  expect(script).not.toContain('in_app_estimate_exp');
  expect(script).toContain('method_um <- "ML"');
  expect(errors).toEqual([]);
});
