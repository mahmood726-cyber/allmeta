// pubbias-tests: the page itself must not scroll sideways at 390 px.
import { test, expect } from '@playwright/test';

test('pubbias-tests: no horizontal page scroll at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/pubbias-tests/index.html');
  await expect(page.locator('#body')).toContainText('Trim-and-fill');
  const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect(w.sw, `scrollWidth ${w.sw} > innerWidth ${w.iw}`).toBeLessThanOrEqual(w.iw + 1);
});
