// pubbias-tests: the page itself must not scroll sideways on narrow viewports.
import { test, expect } from '@playwright/test';

for (const width of [390, 360]) {
  test(`pubbias-tests: no horizontal page scroll at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/pubbias-tests/index.html');
    await expect(page.locator('#body')).toContainText('Trim-and-fill');
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(w.sw, `scrollWidth ${w.sw} > innerWidth ${w.iw}`).toBeLessThanOrEqual(w.iw);
  });
}
