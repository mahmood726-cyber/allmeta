// On a phone (390 px) five pages were wider than the screen because a results table (on rmst-ma also the forest
// plot) could not shrink and pushed the whole one-column grid out: cross-network 680 px, rmst-ma 596, sequential-ma
// 475, multi-outcome-nma 431, nma-global-inconsistency 402. Found by the browser audit of the 17 Dec 2026 merges;
// the fault is older. Wide tables now scroll inside their own keyboard-reachable box.
// The width is compared with the same page with <main> hidden (header and footer only), never with 390 itself.
import { test, expect } from '@playwright/test';

const PAGES = ['cross-network', 'rmst-ma', 'sequential-ma', 'multi-outcome-nma', 'nma-global-inconsistency'];

for (const name of PAGES) {
  test(`${name}: at phone width the results do not widen the page`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${name}/index.html`);
    await expect(page.locator('main table').first()).toBeVisible();
    await expect(page.locator('main tbody tr').first()).toBeVisible();
    const r = await page.evaluate(() => {
      const main = document.querySelector('main'), de = document.documentElement;
      const withMain = de.scrollWidth;
      const out = [];
      main.querySelectorAll('.panel').forEach(p => {
        const pr = p.getBoundingClientRect();
        p.querySelectorAll('table, svg, textarea, select, input, button').forEach(el => {
          const r = el.getBoundingClientRect(); if (!r.width) return;
          let boxed = false;
          for (let q = el.parentElement; q && q !== p; q = q.parentElement) if (/(auto|scroll)/.test(getComputedStyle(q).overflowX)) boxed = true;
          if (!boxed && r.right > pr.right + 1) out.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} ends at ${Math.round(r.right)}, its panel at ${Math.round(pr.right)}`);
        });
      });
      const boxes = [...main.querySelectorAll('.table-scroll')].map(b => ({ scrolls: b.scrollWidth > b.clientWidth + 1, tabindex: b.getAttribute('tabindex'), label: b.getAttribute('aria-label') }));
      main.style.display = 'none';
      const withoutMain = de.scrollWidth;
      main.style.display = '';
      return { withMain, withoutMain, out, boxes };
    });
    expect(r.out, 'parts that stick out of their panel').toEqual([]);
    expect(r.withMain, JSON.stringify(r)).toBeLessThanOrEqual(r.withoutMain + 1);
    expect(r.boxes.length).toBeGreaterThan(0);
    for (const b of r.boxes) { expect(b.tabindex).toBe('0'); expect(b.label).toBeTruthy(); }
  });
}
