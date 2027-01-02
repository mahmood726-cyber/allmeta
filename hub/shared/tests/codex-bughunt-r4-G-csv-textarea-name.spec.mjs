// Round 4 / G: the "paste CSV" box had only a placeholder, so screen readers announced an unnamed edit field on ~18 pages.
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
for (const pg of ['bucher', 'copas', 'forest-plot', 'funnel-plot', 'heterogeneity', 'hsroc', 'p-curve', 'pet-peese', 'proportion-ma', 'pubbias-tests']) {
  test(`${pg}: pasted-CSV textarea has an accessible name`, async ({ page }) => {
    await page.goto(`${BASE}/${pg}/index.html`);
    const ta = page.locator('.alm-csv textarea').first();
    await expect(ta).toHaveCount(1);
    const name = await ta.evaluate((e) => e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].textContent) || e.getAttribute('aria-labelledby') || '');
    expect(name.trim().length).toBeGreaterThan(3);
  });
}
