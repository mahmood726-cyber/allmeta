import { test, expect } from '@playwright/test';

// F17: robma overflowed a 390px screen by 200px (grid track grew to the wide tables) and pushed
// "Download results JSON", "Run publication-bias ensemble" and the R script button off screen.
test('robma stays inside a 390px screen and its action buttons are reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/robma/index.html');
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => {
    const ids = ['btn-r', 'btn-export', 'btn-psma'];
    return {
      inner: window.innerWidth,
      scroll: document.documentElement.scrollWidth,
      off: ids.filter(id => { const b = document.getElementById(id); return b && b.getBoundingClientRect().right > window.innerWidth + 1; }),
    };
  });
  expect(r.scroll).toBeLessThanOrEqual(r.inner);
  expect(r.off).toEqual([]);
});
