import { test, expect } from '@playwright/test';

// F7: at 390px every tab button used to render blank (label span hidden, other span empty).
test('nma-pro-v8.0 tabs keep a readable label at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForSelector('.tabs-nav .tab-btn');
  const res = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('.tabs-nav .tab-btn'));
    return { n: btns.length, blank: btns.filter(b => b.innerText.trim() === '').map(b => b.dataset.tab) };
  });
  expect(res.n).toBeGreaterThan(10);
  expect(res.blank).toEqual([]);
});
