// hsroc: after Clear all there is no plot, yet the five chart-download buttons stayed enabled and did nothing, silently.
import { test, expect } from '@playwright/test';
test('hsroc: chart-download buttons are disabled when there is no plot, enabled again after Undo', async ({ page }) => {
  await page.goto('/hsroc/index.html');
  await expect(page.locator('#sroc-host svg')).toHaveCount(1);
  const btns = page.locator('#alm-chart-mount button[data-fmt]');
  expect(await btns.count()).toBe(5);
  for (let i = 0; i < 5; i++) await expect(btns.nth(i)).toBeEnabled();
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('dialog[data-role="confirm-clear"] button[value="confirm"]').click();
  await expect(page.locator('#sroc-host svg')).toHaveCount(0);
  for (let i = 0; i < 5; i++) await expect(btns.nth(i)).toBeDisabled();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#sroc-host svg')).toHaveCount(1);
  for (let i = 0; i < 5; i++) await expect(btns.nth(i)).toBeEnabled();
});
