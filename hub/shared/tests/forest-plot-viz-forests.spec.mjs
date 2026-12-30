import { test, expect } from '@playwright/test';
test('rainforest, thick forest and caterpillar draw, and a plot of old inputs is cleared', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/forest-plot/');
  await page.locator('#f-data').fill('Precise, 0.10, 0.05\nMiddle, 0.30, 0.15\nVague, -0.20, 0.60');
  await page.locator('#fvz-panel > summary').click();
  for (const type of ['rain', 'thick', 'caterpillar']) {
    await page.locator('#fvz-type').selectOption(type); await expect(page.locator('#fvz-plot')).toBeHidden();
    await page.locator('#fvz-run').click();
    await expect(page.locator('#fvz-plot svg')).toBeVisible(); await expect(page.locator('#fvz-plot svg')).toContainText('Vague');
  }
  await page.locator('#f-data').fill('Precise, 0.10, 0.05\nMiddle, 0.90, 0.15');
  await expect(page.locator('#fvz-plot')).toBeHidden(); await expect(page.locator('#fvz-message')).toContainText('Inputs changed');
  await page.locator('#fvz-run').click(); await expect(page.locator('#fvz-message')).toContainText('Drawn for 2 studies');
  expect(errors).toEqual([]);
});
