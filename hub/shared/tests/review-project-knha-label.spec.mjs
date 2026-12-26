/**
 * review-project-knha-label.spec.mjs: the Knapp-Hartung control on the Synthesis tab must agree with the
 * interval beside it. With the fixed-effect model the pool uses a Wald (normal) interval, never
 * Knapp-Hartung, but a box ticked earlier stayed ticked (greyed out), so the page showed
 * "Knapp-Hartung" ticked next to a Wald interval.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('fixed-effect model: Knapp-Hartung box is not shown ticked beside the Wald interval', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('ma-studies-v1', JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: new Date().toISOString(), studies: [
      { label: 'A', est: -0.3, se: 0.15 }, { label: 'B', est: -0.1, se: 0.2 },
      { label: 'C', est: -0.5, se: 0.25 }, { label: 'D', est: 0.05, se: 0.18 }] }));
  });
  await page.goto(ALM_BASE_URL + '/review-project/');
  await page.click('#tabnav [data-tab=synthesis]');
  await page.check('[data-synth=knha]');
  await expect(page.locator('.result-card .meta')).toContainText('Knapp');
  await page.selectOption('[data-synth=method]', 'FE');
  const meta = await page.locator('.result-card .meta').innerText();
  expect(meta).toContain('fixed-effect');
  expect(meta).not.toContain('Knapp');
  await expect(page.locator('[data-synth=knha]')).not.toBeChecked();
  // the choice is kept: back on a random-effects model the interval is Knapp-Hartung again
  await page.selectOption('[data-synth=method]', 'DL');
  await expect(page.locator('.result-card .meta')).toContainText('Knapp');
  await expect(page.locator('[data-synth=knha]')).toBeChecked();
});
