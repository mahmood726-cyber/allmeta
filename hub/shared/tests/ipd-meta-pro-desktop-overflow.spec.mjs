// IPD-Meta-Pro: the closed Analysis menu must not push the page wider than the window at desktop widths.
import { test, expect } from '@playwright/test';

for (const width of [1280, 1440]) {
  test(`ipd-meta-pro: no horizontal page scroll at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/IPD-Meta-Pro/ipd-meta-pro.html');
    await page.waitForTimeout(1500);
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(w.sw, `scrollWidth ${w.sw} > innerWidth ${w.iw}`).toBeLessThanOrEqual(w.iw + 1);
  });
}
