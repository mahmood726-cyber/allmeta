// Sensitivity table (beta, gamma) in the missing-results panel of the traffic-light page.
import { test, expect } from '@playwright/test';
const BASE = process.env.ALM_BASE_URL || 'http://localhost:8088';
test.beforeEach(async ({ page }) => { await page.goto(`${BASE}/rob-traffic-light/index.html`); });
const open = async page => { await page.locator('#orb-sens > summary').click(); await expect(page.locator('#orb-sens-out')).toContainText('settings tried', { timeout: 20000 }); };

test('epilepsy example as risk ratios: the paper\'s numbers and where the conclusion changes', async ({ page }) => {
  await page.click('#orb-example'); await open(page);
  const out = page.locator('#orb-sens-out');
  await expect(out).toContainText('3.22 (1.27 to 8.65)');
  await expect(out).toContainText('1.95 (0.84 to 3.99)');
  await expect(out).toContainText('2.14 (0.94 to 4.44)');
  await expect(out).toContainText('1.99 (0.85 to 4.09)');
  await expect(out).toContainText('22 of 26 settings tried');
  await expect(out).toContainText('cannot be tested from the data');
  await expect(out).not.toContainText(/NaN|undefined|Infinity/);
  await page.selectOption('#orb-scale', 'raw');
  await expect(out).toContainText('1.169 (0.239 to 2.157)');
  await expect(page.locator('#orb-out')).toContainText('no longer excludes no difference under 3 of 3');
});
test('results follow the data and vanish when the data are unusable', async ({ page }) => {
  await page.click('#orb-example'); await open(page);
  await page.fill('#orb-un', 'X, 56');
  await expect(page.locator('#orb-sens-out')).not.toContainText('1.95 (0.84 to 3.99)');
  await expect(page.locator('#orb-sens-out')).toContainText('settings tried', { timeout: 20000 });
  await page.fill('#orb-un', 'X, none');
  await expect(page.locator('#orb-sens')).toBeHidden();
  await expect(page.locator('#orb-sens-out table')).toHaveCount(0);
});
test('no overflow at 390 px, controls labelled, page stays responsive', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#orb-example');
  await page.evaluate(() => { window.__gap = 0; let t = performance.now(); setInterval(() => { const n = performance.now(); window.__gap = Math.max(window.__gap, n - t); t = n; }, 10); });
  await open(page);
  expect(await page.evaluate(() => window.__gap)).toBeLessThan(1000);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(await page.locator('#orb-scale').evaluate(e => e.labels.length)).toBe(1);
});
