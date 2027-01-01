// agy bug hunt F11: at 390 px every main navigation tab on PairwisePro rendered as a blank 16x16 box
// (icon hidden by `.tab-btn span:first-child` at <=768px and label hidden by `.tab-btn__text` at <=640px).
import { test, expect } from '@playwright/test';
const PAGE = '/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';
test('main navigation tabs stay identifiable at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(PAGE);
  const blank = await page.evaluate(() =>
    [...document.querySelectorAll('.tabs-nav > .tab-btn')]
      .filter(b => b.innerText.trim() === '').map(b => b.dataset.tab));
  expect(blank).toEqual([]);
  expect(await page.locator('.tabs-nav > .tab-btn').count()).toBeGreaterThanOrEqual(15);
});
