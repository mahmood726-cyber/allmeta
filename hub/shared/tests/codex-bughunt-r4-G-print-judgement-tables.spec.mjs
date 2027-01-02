// Round 4 / G: printing CINeMA / GRADE-CERQual cut off the right-hand columns (Final rating / relevance / overall) because the table sat in a
// scroll wrapper that cannot scroll on paper.
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
for (const pg of ['cinema', 'cerqual']) {
  test(`${pg}: the findings table fits an A4 page when printed`, async ({ page }) => {
    await page.setViewportSize({ width: 794, height: 1123 });
    await page.goto(`${BASE}/${pg}/index.html`);
    await page.waitForTimeout(500);
    const demo = page.getByRole('button', { name: /load demo/i }).first();
    if (await demo.count()) await demo.click();
    await page.emulateMedia({ media: 'print' });
    const r = await page.evaluate(() => {
      const t = document.querySelector('#tbl');
      const cw = document.documentElement.clientWidth;
      return { right: Math.round(t.getBoundingClientRect().right), cw, sideways: document.documentElement.scrollWidth - cw };
    });
    expect(r.right).toBeLessThanOrEqual(r.cw);
    expect(r.sideways).toBeLessThanOrEqual(0);
  });
}
