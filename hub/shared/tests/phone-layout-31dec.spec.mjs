/** 31 Dec: on a 390 px phone the page must not scroll sideways. */
import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 390, height: 800 } });

for (const p of ['citation-chaser', 'robma', 'spec-collapse', 'hsroc', 'focus-studio']) {
  test(`${p}: no sideways page scroll at 390 px`, async ({ page }) => {
    await page.goto(`/${p}/index.html`);
    await page.waitForTimeout(500);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(sw).toBeLessThanOrEqual(392);
  });
}
