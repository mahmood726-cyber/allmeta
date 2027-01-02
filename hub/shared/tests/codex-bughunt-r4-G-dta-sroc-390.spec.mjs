// Round 4 / G: dta-sroc scrolled sideways (33 px) at 390 px width.
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
for (const scheme of ['light', 'dark']) {
  test(`dta-sroc has no horizontal overflow at 390 px (${scheme})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(`${BASE}/dta-sroc/index.html`);
    await page.waitForTimeout(400);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
  });
}
