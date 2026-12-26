/**
 * paper-primary-result.spec.mjs: the Paper Studio "Primary result" line is filled from the pooled result
 * the analysis pages publish on the ma-pooled-v1 bus.
 *
 * alm-paper-bridge.js hands paper-studio.js a results object, but paper-studio.js reads
 * results.or / lci / uci (and n) while the bridge supplied estimate / ciLow / ciHigh, so the Primary
 * result stayed at its placeholders even with a pooled result on the bus.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('Primary result shows the pooled estimate and CI from the ma-pooled-v1 bus', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('ma-pooled-v1', JSON.stringify({
      _schema: 'ma-pooled-v1', _savedAt: new Date().toISOString(),
      results: [{ pointEstimate: 0.8, ciLo: 0.65, ciHi: 0.98, scale: 'ratio', measure: 'RR', k: 5, nTotal: 1200, model: 'random' }]
    }));
  });
  await page.goto(ALM_BASE_URL + '/paper/');
  const line = page.locator('#paperCanvas p', { hasText: 'Primary result.' }).first();
  await expect(line).toBeVisible();
  const txt = (await line.innerText()).replace(/\s+/g, ' ');
  expect(txt).toContain('0.8');
  expect(txt).toContain('0.65');
  expect(txt).toContain('0.98');
});
