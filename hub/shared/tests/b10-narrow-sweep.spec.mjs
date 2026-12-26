// B10 browser sweep: no sideways page scroll at 390 px on bucher, cinema, transitivity,
// including after the page has been driven (demo/example loaded, results rendered).
import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

const overflow = (page) => page.evaluate(() => ({
  sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));

test('bucher: no sideways scroll at 390 px (text inputs + grid min-content)', async ({ page }) => {
  await page.goto('/bucher/index.html');
  await page.waitForTimeout(400);
  const o = await overflow(page);
  expect(o.sw).toBeLessThanOrEqual(o.cw + 1);
});

test('cinema: export buttons wrap, no sideways scroll at 390 px', async ({ page }) => {
  await page.goto('/cinema/index.html');
  await page.locator('#btn-demo').click();
  const o = await overflow(page);
  expect(o.sw).toBeLessThanOrEqual(o.cw + 1);
});

test('transitivity: results tables scroll inside their panel at 390 px', async ({ page }) => {
  await page.goto('/transitivity/index.html');
  for (const b of await page.locator('button').all()) {
    if (await b.isVisible()) await b.click({ timeout: 800, noWaitAfter: true }).catch(() => {});
  }
  const o = await overflow(page);
  expect(o.sw).toBeLessThanOrEqual(o.cw + 1);
});
