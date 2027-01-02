import { test, expect } from '@playwright/test';

test('PairwisePro bundle: the header controls fit a 1280 px window', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html');
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, right: document.getElementById('themeToggle').getBoundingClientRect().right }));
  expect(m.sw).toBeLessThanOrEqual(m.cw);
  expect(m.right).toBeLessThanOrEqual(m.cw);
});
