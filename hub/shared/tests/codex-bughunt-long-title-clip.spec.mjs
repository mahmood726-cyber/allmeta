// A 100+ character plot title must stay inside the figure on screen and in the exported SVG.
import { test, expect } from '@playwright/test';

const TITLE = 'International Multicenter Meta-Analysis of Intensive Statin Therapy on All-Cause Mortality Outcomes 2025';

for (const [page_, host] of [['funnel-plot', '#svg-host svg'], ['meta-regression', '#svg-host svg'], ['cumulative-subgroup', '#svg-host svg']]) {
  test(`${page_}: long title is not clipped`, async ({ page }) => {
    await page.goto(`/${page_}/index.html`);
    await page.fill('#f-title', TITLE);
    await page.waitForTimeout(500);
    const r = await page.evaluate((sel) => {
      const svg = document.querySelector(sel);
      const sr = svg.getBoundingClientRect();
      const t = [...svg.querySelectorAll('text')].find(x => /International/.test(x.textContent));
      const b = t.getBoundingClientRect();
      return { left: b.left - sr.left, right: sr.right - b.right, text: t.textContent, tip: !!t.querySelector('title') };
    }, host);
    expect(r.left).toBeGreaterThanOrEqual(-1);
    expect(r.right).toBeGreaterThanOrEqual(-1);
    expect(r.tip).toBe(true);
    // the page's own title field keeps the full text
    await expect(page.locator('#f-title')).toHaveValue(TITLE);
  });
}
