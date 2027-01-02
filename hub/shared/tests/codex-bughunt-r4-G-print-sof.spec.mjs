// Round 4 / G: printing the GRADE summary-of-findings table cut off its right-hand columns (certainty of evidence).
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
test('grade-sof: the SoF table fits an A4 page when printed', async ({ page }) => {
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.goto(`${BASE}/grade-sof/index.html`);
  await page.waitForTimeout(500);
  await page.emulateMedia({ media: 'print' });
  const r = await page.evaluate(() => {
    const t = document.querySelector('table.sof');
    const w = t.closest('.sof-wrap');
    return { right: Math.round(t.getBoundingClientRect().right), page: document.documentElement.clientWidth,
             clipped: getComputedStyle(w).overflowX !== 'visible' && w.scrollWidth > w.clientWidth + 1 };
  });
  expect(r.clipped).toBe(false);
  expect(r.right).toBeLessThanOrEqual(r.page);
});
