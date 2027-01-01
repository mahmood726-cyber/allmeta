// Bug hunt (agy round, c3 F1): "Clear all" on copas did nothing. The shared Clear calls restore({}) and restore only
// assigned #src when snap.src existed, so the ten rows, the fit and the share link all stayed.
import { test, expect } from '@playwright/test';
async function clearAll(page) {
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('dialog[data-role="confirm-clear"] button[value="confirm"]').click();
}
test('copas Clear all empties the study list, the fit and the address', async ({ page }) => {
  await page.goto(new URL('/copas/index.html', test.info().project.use.baseURL).href);
  await page.waitForFunction(() => !!window._almLastCopas && !!window._almLastCopas());
  const before = await page.locator('#src').inputValue();
  expect(before.trim().split('\n').length).toBeGreaterThanOrEqual(10);
  await clearAll(page);
  await expect(page.locator('#src')).toHaveValue('');
  await page.waitForFunction(() => !window._almLastCopas());
  expect(await page.evaluate(() => location.hash)).toBe('');
  await expect(page.locator('#src')).toHaveValue('');
});
test('copas Undo after Clear all brings the study list and the fit back', async ({ page }) => {
  await page.goto(new URL('/copas/index.html', test.info().project.use.baseURL).href);
  await page.waitForFunction(() => !!window._almLastCopas && !!window._almLastCopas());
  const before = await page.locator('#src').inputValue();
  await clearAll(page);
  await expect(page.locator('#src')).toHaveValue('');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#src')).toHaveValue(before);
  await page.waitForFunction(() => !!window._almLastCopas());
});
