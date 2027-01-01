import { test, expect } from '@playwright/test';

// F18: spec-collapse overflowed a 390px screen by 27px (single-column grid track `1fr` grew to content min-width).
test('spec-collapse has no horizontal overflow at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/spec-collapse/index.html');
  await page.waitForTimeout(500);
  const w = await page.evaluate(() => ({ inner: window.innerWidth, scroll: document.documentElement.scrollWidth }));
  expect(w.scroll).toBeLessThanOrEqual(w.inner);
});
