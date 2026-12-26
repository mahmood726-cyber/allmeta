/**
 * F-sweep2-layout.spec.mjs — layout faults found by the second browser sweep of the F pages.
 *  - forest-plot: no sideways scroll at 390 px (the single-column grid and fieldsets kept their
 *    minimum content width, 401 px)
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const url = p => BASE + '/' + p + '/index.html';

for (const p of ['forest-plot']) {
  test(`${p} has no sideways scroll at 390px, before and after the example`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(url(p));
    await page.waitForTimeout(400);
    const over = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await over()).toBeLessThanOrEqual(1);
    await page.click('#btn-example');
    await page.waitForTimeout(400);
    expect(await over()).toBeLessThanOrEqual(1);
  });
}

// A wider font moved the axis row of the shared axis control past 390 px by 2 px in CI (Chromium and Firefox).
test('forest-plot has no sideways scroll at 390px with a wide font', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(url('forest-plot'));
  await page.addStyleTag({ content: '*{font-family:"DejaVu Sans",Verdana,sans-serif !important}' });
  await page.waitForTimeout(300);
  const over = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await over()).toBeLessThanOrEqual(1);
  await page.click('#btn-example');
  await page.waitForTimeout(400);
  expect(await over()).toBeLessThanOrEqual(1);
});
